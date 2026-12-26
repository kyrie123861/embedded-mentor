import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

// 模拟最小浏览器 localStorage 供 store 在 Node 环境运行
const memStorage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
    setItem: (k, v) => memStorage.set(k, String(v)),
    removeItem: (k) => memStorage.delete(k),
  },
};
globalThis.localStorage = globalThis.window.localStorage;

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { BUILTIN_EXAM_QUESTIONS, EXAM_CHAPTERS } = await server.ssrLoadModule(
    "/src/data/examBank/index.ts"
  );
  const { parseQuestionBankAuto } = await server.ssrLoadModule("/src/lib/examImporter.ts");
  const { buildDailyPracticeQueue, buildMockExamPaper, matchQuestionsForKnowledgeDoc } =
    await server.ssrLoadModule("/src/lib/examScheduler.ts");
  const { buildTomorrowPlanPreview } = await server.ssrLoadModule("/src/lib/projectFactory.ts");
  const { hybridSearchKnowledge } = await server.ssrLoadModule("/src/lib/rag.ts");
  const { askExpertAgent } = await server.ssrLoadModule("/src/lib/llm.ts");
  const { useAppStore } = await server.ssrLoadModule("/src/store/useAppStore.ts");

  // ==================== 1. 题库质量与四选项严格均衡校验（整改项 #2） ====================
  const totalQ = BUILTIN_EXAM_QUESTIONS.length;
  assert.ok(totalQ >= 300, "题库数量应不少于 300 题");
  const ids = new Set();
  const stems = new Set();
  const ansDist = { A: 0, B: 0, C: 0, D: 0 };
  const diffDist = { L1: 0, L2: 0, L3: 0, L4: 0 };
  const chapterIds = new Set();

  for (const q of BUILTIN_EXAM_QUESTIONS) {
    assert.ok(!ids.has(q.id), `重复 ID: ${q.id}`);
    assert.ok(!stems.has(q.stem), `重复题干: ${q.stem}`);
    assert.equal(q.options.length, 4, `选项不足 4 个: ${q.id}`);
    assert.ok(q.options.every((o) => o && o.trim().length > 0), `空选项: ${q.id}`);
    assert.ok(["A", "B", "C", "D"].includes(q.answer), `非法答案: ${q.id}`);
    ids.add(q.id);
    stems.add(q.stem);
    ansDist[q.answer]++;
    diffDist[q.difficulty]++;
    chapterIds.add(q.chapterId);
  }
  assert.equal(chapterIds.size, EXAM_CHAPTERS.length, "需覆盖全部 8 大考纲章节");

  const ansPct = {};
  for (const k of ["A", "B", "C", "D"]) {
    const pct = (ansDist[k] / totalQ) * 100;
    ansPct[k] = `${pct.toFixed(2)}%`;
    assert.ok(
      pct >= 22 && pct <= 28,
      `整改项#2 失败：选项 ${k} 占比 ${pct.toFixed(2)}% 超出 25% ± 3% 范围`
    );
  }
  // 检查不存在简单固定周期 A,B,C,D,A,B,C,D
  const first16 = BUILTIN_EXAM_QUESTIONS.slice(0, 16)
    .map((q) => q.answer)
    .join("");
  assert.notEqual(first16, "ABCDABCDABCDABCD", "不应呈现机械周期排列");
  console.log(
    `[PASS 1 · 整改#2] 原创题库 ${totalQ} 题，8 章全覆盖；四选项严格均衡:`,
    ansDist,
    ansPct,
    `前16题答案序列=${first16}`
  );

  // ==================== 2. 验收 A：全新用户无项目直接刷题 -> FSRS/画像/次日计划 ====================
  const store = useAppStore.getState();
  assert.equal(store.projects.length, 0, "出厂必须零项目");
  assert.equal(store.knowledgeNodes.length, 0, "出厂必须零知识卡");
  assert.equal(store.capabilitySnapshots.length, 0, "出厂必须无假画像分数");

  const dmaQ = BUILTIN_EXAM_QUESTIONS.find((q) => q.knowledgeNodeId === "kn-exam-mcu-dma");
  const i2cQ = BUILTIN_EXAM_QUESTIONS.find((q) => q.knowledgeNodeId === "kn-exam-bus-i2c");
  const rtosQ = BUILTIN_EXAM_QUESTIONS.find((q) => q.knowledgeNodeId === "kn-exam-rtos-sync");
  assert.ok(dmaQ && i2cQ && rtosQ);

  const r1 = useAppStore.getState().submitExamAnswer({
    question: rtosQ,
    selected: rtosQ.answer,
    confidentBefore: true,
    elapsedSec: 9,
    mode: "daily",
  });
  assert.equal(r1.isCorrect, true);
  assert.equal(r1.fsrsRating, "Easy");

  const r2 = useAppStore.getState().submitExamAnswer({
    question: dmaQ,
    selected: dmaQ.answer,
    confidentBefore: false,
    elapsedSec: 25,
    mode: "daily",
  });
  assert.equal(r2.isCorrect, true);
  assert.equal(r2.fsrsRating, "Good");

  const wrongPick = i2cQ.answer === "A" ? "B" : "A";
  const r3 = useAppStore.getState().submitExamAnswer({
    question: i2cQ,
    selected: wrongPick,
    confidentBefore: true,
    elapsedSec: 18,
    mode: "daily",
  });
  assert.equal(r3.isCorrect, false);
  assert.equal(r3.fsrsRating, "Again");
  assert.equal(r3.isHighConfidenceBlindSpot, true);

  const afterA = useAppStore.getState();
  assert.equal(afterA.knowledgeNodes.length, 3, "应自动生成 3 张 FSRS 知识卡");
  assert.equal(afterA.reviewLogs.filter((l) => l.source === "exam").length, 3);
  assert.ok(afterA.capabilitySnapshots.length >= 1, "无项目刷题后应立即生成能力画像");

  const tomorrow = buildTomorrowPlanPreview(
    afterA.projects,
    afterA.activeProjectId,
    afterA.tasks,
    afterA.knowledgeNodes,
    afterA.planMaxMinutes,
    {
      allQuestions: BUILTIN_EXAM_QUESTIONS,
      attempts: afterA.examAttempts,
      wrongQuestions: afterA.wrongQuestions,
    }
  );
  assert.ok(
    tomorrow.items.some((i) => i.type === "exam_due" || i.type === "reinforce"),
    "次日计划必须出现到期复习题或盲区复习题"
  );
  console.log(
    `[PASS 2 · 验收A] 无项目直刷生成 ${afterA.knowledgeNodes.length} 张 FSRS 卡 + 能力画像，次日计划 ${tomorrow.items.length} 项`
  );

  // ==================== 3. 验收 B：错题图谱 + 模拟考 + 源码联动攻坚 ====================
  const paper = buildMockExamPaper(BUILTIN_EXAM_QUESTIONS, 10);
  assert.equal(paper.length, 10);
  const mockAnswers = {};
  paper.forEach((q, idx) => {
    mockAnswers[q.id] = idx < 7 ? q.answer : q.answer === "A" ? "B" : "A";
  });
  const mockRec = useAppStore.getState().submitMockExam({
    title: "验收模拟考试",
    startedAt: "2026-12-26 02:30:00",
    durationMinutes: 15,
    elapsedSeconds: 320,
    questions: paper,
    answers: mockAnswers,
    confidenceMap: {},
  });
  assert.equal(mockRec.correctCount, 7);
  assert.equal(mockRec.scorePct, 70);
  assert.equal(mockRec.passed, true);
  assert.ok(useAppStore.getState().wrongQuestions.length >= 4);

  useAppStore.getState().createUserProject({
    id: "proj-e2e-stm32",
    name: "STM32 DMA 串口采集板",
    goal: "测试 DMA 错题联动",
    path: "D:\\MockSTM32",
    projectType: "cmake",
    profile: {
      chip: "STM32F103RCT6",
      buildCmd: "cmake --build build",
      flashCmd: "openocd",
      serialPort: "COM3",
      baudRate: 115200,
      peripherals: ["USART1", "DMA1", "I2C1"],
      structureSummary: "STM32 DMA test",
      detectedFiles: ["Core/Src/usart.c"],
      sourceSamples: [
        {
          file: "usart.c",
          relPath: "Core/Src/usart.c",
          content:
            "void MX_DMA_Init(void) {\n  HAL_UART_Receive_DMA(&huart1, rx_buf, 256);\n  uint16_t rem = __HAL_DMA_GET_COUNTER(huart1.hdmarx);\n}\n",
        },
      ],
    },
    currentStep: "codegen",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const dmaWrongRes = useAppStore.getState().submitExamAnswer({
    question: dmaQ,
    selected: dmaQ.answer === "A" ? "C" : "A",
    confidentBefore: false,
    elapsedSec: 20,
    mode: "chapter",
  });
  assert.ok(dmaWrongRes.generatedDrill);
  assert.equal(dmaWrongRes.generatedDrill.sourceFile, "Core/Src/usart.c");
  console.log(
    `[PASS 3 · 验收B] 错题进图谱(${useAppStore.getState().wrongQuestions.length}题)、模考 ${mockRec.score}/75、源码联动攻坚：${dmaWrongRes.generatedDrill.sourceFile}`
  );

  // ==================== 4. 整改项 #1 & 验收 C：多薄弱节点高压场景下导入题保底进入每日一练 (>=30%) ====================
  // 故意再制造大量不同知识点的薄弱节点（覆盖 12+ 个独立知识点，使 weak_new 候选远超 10 题）
  const seenNodes = new Set(useAppStore.getState().knowledgeNodes.map((n) => n.id));
  for (const q of BUILTIN_EXAM_QUESTIONS) {
    if (seenNodes.size >= 14) break;
    if (seenNodes.has(q.knowledgeNodeId)) continue;
    seenNodes.add(q.knowledgeNodeId);
    useAppStore.getState().submitExamAnswer({
      question: q,
      selected: q.answer === "A" ? "B" : "A",
      confidentBefore: false,
      elapsedSec: 22,
      mode: "chapter",
    });
  }

  const mdText = fs.readFileSync(path.resolve("docs/templates/sample-questions.md"), "utf8");
  const mdParsed = parseQuestionBankAuto(mdText, "sample-questions.md");
  assert.equal(mdParsed.format, "markdown");
  assert.equal(mdParsed.questions.length, 4);
  const impMd = useAppStore.getState().importCustomQuestions(mdParsed.questions);
  assert.equal(impMd.added, 4);

  const jsonText = fs.readFileSync(path.resolve("docs/templates/sample-questions.json"), "utf8");
  const jsonParsed = parseQuestionBankAuto(jsonText, "sample-questions.json");
  assert.equal(jsonParsed.format, "json");
  assert.equal(jsonParsed.questions.length, 2);
  const impJson = useAppStore.getState().importCustomQuestions(jsonParsed.questions);
  assert.equal(impJson.added, 2);

  const stC = useAppStore.getState();
  assert.ok(stC.knowledgeNodes.length >= 14, "应存在 >=14 个薄弱/已练知识点以复现高压挤占场景");
  const mergedBank = [...stC.customQuestions, ...BUILTIN_EXAM_QUESTIONS];

  // 测试标准 10 题每日一练：在 14+ 薄弱节点下，导入题必须保底占 >= 3/10（>=30%）
  const daily10 = buildDailyPracticeQueue(
    mergedBank,
    stC.knowledgeNodes,
    stC.examAttempts,
    stC.wrongQuestions,
    10
  );
  assert.equal(daily10.length, 10);
  const importedInDaily10 = daily10.filter((item) => item.question.source !== "builtin");
  const importedMdInDaily10 = daily10.filter((item) => item.question.source === "imported-md");
  assert.ok(
    importedInDaily10.length >= 3,
    `整改项#1 失败：10题每日一练中导入题仅 ${importedInDaily10.length}/10，未达到 >=30% 保底配额`
  );
  assert.ok(importedMdInDaily10.length >= 1, "导入的 Markdown 题目必须进入每日一练调度");
  console.log(
    `[PASS 4 · 整改#1 & 验收C] 在 ${stC.knowledgeNodes.length} 个薄弱节点高压场景下，每日一练(10题)含导入题 ${importedInDaily10.length}/10 (MD:${importedMdInDaily10.length})，优先级构成：`,
    daily10.map((x) => `${x.priority}(${x.question.source})`)
  );

  // ==================== 5. 整改项 #3：知识库检索阈值与专家防幻觉分支验证 ====================
  const docs = stC.knowledgeDocs;
  const irrelevantQueries = [
    "xyzqwe123456",
    "今天中午吃红烧肉还是麻辣烫",
    "火星表面大气压与太空旅行票价",
    "的了是在我有和就什么怎么",
    "asdfghjkl qwertyuiop",
    "STM9999 XYZ_MAGIC_REG",
  ];
  for (const iq of irrelevantQueries) {
    const hits = hybridSearchKnowledge(iq, docs, 5);
    assert.equal(
      hits.length,
      0,
      `整改项#3 失败：无关查询「${iq}」仍返回 ${hits.length} 条结果（最高分 ${hits[0]?.score}）`
    );
  }

  // 验证专家回答在无关查询时严格走「知识库无此依据，以下为推测」分支
  const offlineProvider = {
    ...stC.providers[0],
    hasKey: false,
  };
  const unrelatedReply = await askExpertAgent({
    expertRole: "firmware",
    userPrompt: "今天中午吃红烧肉还是麻辣烫，帮我查一下芯片手册",
    provider: offlineProvider,
    context: {
      devices: [],
      recentBugs: [],
      weakNodes: [],
      knowledgeDocs: docs,
    },
  });
  assert.equal(unrelatedReply.hasKnowledgeGround, false, "无关查询必须无知识库依据");
  assert.equal(unrelatedReply.citations.length, 0, "无关查询禁止附带不相关引用");
  assert.ok(
    unrelatedReply.content.includes("知识库无此依据，以下为推测"),
    "专家回答必须明确声明「知识库无此依据，以下为推测」"
  );

  // 验证正常嵌入式专业查询召回不受影响
  const validQueries = [
    "DMA",
    "DMA 中断",
    "I2C",
    "I2C 死锁",
    "SPI",
    "UART",
    "FreeRTOS",
    "ROS2 TF2",
    "STM32 RM0008",
  ];
  const recallSummary = {};
  for (const vq of validQueries) {
    const hits = hybridSearchKnowledge(vq, docs, 5);
    assert.ok(hits.length >= 1, `整改项#3 回归失败：正常查询「${vq}」召回为空`);
    recallSummary[vq] = `${hits.length}条(top=${hits[0].score})`;
  }

  const groundedReply = await askExpertAgent({
    expertRole: "firmware",
    userPrompt: "DMA 中断回调处理串口接收需要注意什么",
    provider: offlineProvider,
    context: {
      devices: [],
      recentBugs: [],
      weakNodes: [],
      knowledgeDocs: docs,
    },
  });
  assert.equal(groundedReply.hasKnowledgeGround, true, "正常 DMA 查询应命中知识库依据");
  assert.ok(groundedReply.citations.length >= 1);

  console.log(
    `[PASS 5 · 整改#3] 5 组无关/停用词查询全部返回 0 条且专家走「知识库无此依据」分支；9 组正常专业查询召回完好：`,
    recallSummary
  );

  // ==================== 6. 知识库条目底部同知识点刷题匹配检验 ====================
  const dmaDoc = docs.find((d) => /dma/i.test(`${d.title} ${d.peripheral ?? ""}`));
  assert.ok(dmaDoc);
  const matchedForDoc = matchQuestionsForKnowledgeDoc(dmaDoc, mergedBank, 2);
  assert.equal(matchedForDoc.length, 2);
  console.log(
    `[PASS 6] 知识库条目「${dmaDoc.title}」联动匹配 ${matchedForDoc.length} 道同知识点考题：`,
    matchedForDoc.map((q) => q.knowledgeTag)
  );
} finally {
  await server.close();
}
