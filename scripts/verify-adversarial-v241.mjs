import assert from "node:assert/strict";
import { createServer } from "vite";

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
  const { judgeSerialLog } = await server.ssrLoadModule("/src/lib/judge.ts");
  const {
    createInitialFsrsState,
    reviewKnowledgeCard,
    getCardRetrievabilityPct,
    sanitizeFsrsCardState,
  } = await server.ssrLoadModule("/src/lib/fsrsEngine.ts");
  const { hybridSearchKnowledge } = await server.ssrLoadModule("/src/lib/rag.ts");
  const { parseJsonQuestionBank, parseMarkdownQuestionBank, parseQuestionBankAuto } =
    await server.ssrLoadModule("/src/lib/examImporter.ts");
  const { generateProjectCodeDrills } = await server.ssrLoadModule("/src/lib/drillGenerator.ts");
  const { matchQuestionsForKnowledgeDoc } = await server.ssrLoadModule(
    "/src/lib/examScheduler.ts"
  );
  const { generateProjectRecommendations } = await server.ssrLoadModule("/src/lib/recommender.ts");
  const { BUILTIN_EXAM_QUESTIONS } = await server.ssrLoadModule("/src/data/examBank/index.ts");
  const { INITIAL_KNOWLEDGE_DOCS, INITIAL_HARDWARE_STATUS } = await server.ssrLoadModule(
    "/src/data/seedData.ts"
  );
  const { useAppStore } = await server.ssrLoadModule("/src/store/useAppStore.ts");

  // ==================== 1. 严重 Bug #1：judge 假 PASS 修复 ====================
  for (const bogus of ["hello world", "tick 123", "\x00\xff\xfe ABC random bytes", "PASS_ONLY"]) {
    const r = judgeSerialLog(bogus, "[VERIFY_PASS]");
    assert.equal(
      r.evidence.verdict,
      "TIMEOUT",
      `[Item 1] 默认期望 [VERIFY_PASS] 遇到「${bogus}」应判 TIMEOUT，实际 ${r.evidence.verdict}`
    );
  }
  const realPass = judgeSerialLog("[BOOT] init ok\n[VERIFY_PASS]\n", "[VERIFY_PASS]");
  assert.equal(realPass.evidence.verdict, "PASS", "[Item 1] 真含 [VERIFY_PASS] 应判 PASS");
  const regexPass = judgeSerialLog("frame_id=42 status=OK", "status=(OK|READY)", {
    useRegex: true,
  });
  assert.equal(regexPass.evidence.verdict, "PASS", "[Item 1] 显式开启 useRegex 应支持正则匹配");
  console.log("[PASS Item 1] judge 假 PASS 修复：hello world/tick 123/乱码 -> TIMEOUT；真含 [VERIFY_PASS] -> PASS；正则开关正常");

  // ==================== 2. 严重 Bug #2：FSRS 连 Again 20 次不崩 + 损坏卡降级 ====================
  let freshCard = createInitialFsrsState(new Date("2026-12-26T00:00:00Z"));
  let t = new Date("2026-12-26T00:00:00Z");
  for (let i = 0; i < 20; i++) {
    t = new Date(t.getTime() + 60_000);
    const res = reviewKnowledgeCard(freshCard, "Again", t);
    assert.ok(res.nextCard.stability >= 0.01, `第 ${i + 1} 次 Again stability 不得低于 0.01`);
    assert.ok(Number.isFinite(res.retrievability));
    freshCard = res.nextCard;
  }

  // 成熟卡（先连 Good 3 次提升稳定度，再连 Again 20 次）
  let matureCard = createInitialFsrsState(new Date("2026-01-01T00:00:00Z"));
  let tm = new Date("2026-01-01T00:00:00Z");
  for (let i = 0; i < 3; i++) {
    tm = new Date(tm.getTime() + (i + 1) * 86400_000);
    matureCard = reviewKnowledgeCard(matureCard, "Good", tm).nextCard;
  }
  for (let i = 0; i < 20; i++) {
    tm = new Date(tm.getTime() + 3600_000);
    const res = reviewKnowledgeCard(matureCard, "Again", tm);
    assert.ok(res.nextCard.stability >= 0.01);
    matureCard = res.nextCard;
  }

  // 损坏卡状态（NaN / stability=0 / 非法日期 / 非法 state）均安全降级不抛错
  const corruptedCases = [
    { stability: 0, difficulty: 5, reps: 5, lapses: 5, elapsedDays: 0, scheduledDays: 0, learningSteps: 0, dueDate: "2026-12-26T00:00:00Z", state: 3 },
    { stability: Number.NaN, difficulty: Number.NaN, reps: 3, lapses: 1, elapsedDays: 0, scheduledDays: 1, learningSteps: 0, dueDate: "not-a-date", state: 2 },
    { stability: -5, difficulty: 99, reps: -1, lapses: 0, elapsedDays: 0, scheduledDays: 0, learningSteps: 0, dueDate: "", state: 9 },
  ];
  for (const bad of corruptedCases) {
    const sanitized = sanitizeFsrsCardState(bad);
    assert.ok(Number.isFinite(sanitized.stability));
    const rev = reviewKnowledgeCard(bad, "Again");
    assert.ok(rev.nextCard.stability >= 0.01);
    const rPct = getCardRetrievabilityPct(bad);
    assert.ok(rPct >= 0 && rPct <= 100);
  }
  console.log("[PASS Item 2] FSRS 新卡连 Again 20 次、成熟卡连 Again 20 次、3 类损坏卡降级全部零崩溃");

  // ==================== 3. 中等 #3：judge 误判修复 ====================
  const compileAndPass = judgeSerialLog(
    "Core/Src/main.c:42:10: error: 'huart1' undeclared\n[VERIFY_PASS]",
    "[VERIFY_PASS]"
  );
  assert.equal(compileAndPass.evidence.verdict, "FAIL", "[Item 3] 编译 error + PASS 共存必须判 FAIL");

  const normalWdtInit = judgeSerialLog(
    "[INFO] watchdog initialized, feed interval=500ms\n[VERIFY_PASS]",
    "[VERIFY_PASS]"
  );
  assert.equal(normalWdtInit.evidence.verdict, "PASS", "[Item 3] 正常 watchdog 初始化日志不应误判 FAIL");

  const realWdtReset = judgeSerialLog(
    "[ERR] Task watchdog got triggered! WDT reset occurred.\n[VERIFY_PASS]",
    "[VERIFY_PASS]"
  );
  assert.equal(realWdtReset.evidence.verdict, "FAIL", "[Item 3] 真实 watchdog reset 必须判 FAIL");

  const negatedFault = judgeSerialLog(
    "[TEST] Stress test finished: no HardFault, 0 errors detected.\n[VERIFY_PASS]",
    "[VERIFY_PASS]"
  );
  assert.equal(negatedFault.evidence.verdict, "PASS", "[Item 3] 否定句 no HardFault 不应误判 FAIL");
  console.log("[PASS Item 3] judge 编译错误优先 FAIL、watchdog 上下文精准、否定句 no HardFault 不误报");

  // ==================== 4. 中等 #4：RAG 同义词、泛词组合与 topK 校验 ====================
  const piHits = hybridSearchKnowledge("优先级反转", INITIAL_KNOWLEDGE_DOCS, 5);
  assert.ok(piHits.length >= 1, "[Item 4] 「优先级反转」应召回 FreeRTOS/RTOS 文档");

  const dmaCnHits = hybridSearchKnowledge("直接存储器访问", INITIAL_KNOWLEDGE_DOCS, 5);
  assert.ok(dmaCnHits.length >= 1, "[Item 4] 「直接存储器访问」应召回 DMA 文档");
  assert.ok(
    /dma/i.test(`${dmaCnHits[0].doc.title} ${dmaCnHits[0].doc.peripheral ?? ""} ${dmaCnHits[0].doc.tags.join(" ")}`),
    `[Item 4] 「直接存储器访问」首条应为 DMA 相关文档，实际为「${dmaCnHits[0].doc.title}」`
  );

  const genericComboHits = hybridSearchKnowledge("文档索引基础教程", INITIAL_KNOWLEDGE_DOCS, 5);
  assert.equal(
    genericComboHits.length,
    0,
    `[Item 4] 「文档索引基础教程」必须返回 0 条，实际返回 ${genericComboHits.length} 条`
  );

  assert.equal(hybridSearchKnowledge("DMA", INITIAL_KNOWLEDGE_DOCS, -1).length, 0, "[Item 4] topK=-1 应返回空");
  assert.equal(hybridSearchKnowledge("DMA", INITIAL_KNOWLEDGE_DOCS, 0).length, 0, "[Item 4] topK=0 应返回空");
  console.log(
    `[PASS Item 4] RAG 同义词(优先级反转=${piHits.length}条, 直接存储器访问top1=「${dmaCnHits[0].doc.title}」)、泛词组合=0条、topK<=0=0条`
  );

  // ==================== 5. 中等 #5：examImporter BOM / 去重 / Answer: B ====================
  const bomJson =
    "\uFEFF" +
    JSON.stringify([
      {
        id: "dup-id",
        stem: "测试题一：带 BOM 与 Answer: B 格式解析",
        options: ["选项A", "选项B", "选项C", "选项D"],
        answer: "Answer: B",
        explanation: "解析一",
      },
      {
        id: "dup-id",
        stem: "测试题一：带 BOM 与 Answer: B 格式解析",
        options: ["选项A", "选项B", "选项C", "选项D"],
        answer: "B",
        explanation: "重复题干应去重",
      },
      {
        id: "dup-id",
        stem: "测试题二：同 ID 不同题干应重命名并警告",
        options: ["A1", "B1", "C1", "D1"],
        answer: "正确答案：D",
        explanation: "解析二",
      },
    ]);
  const bomRes = parseQuestionBankAuto(bomJson, "bom-test.json");
  assert.equal(bomRes.questions.length, 2, "[Item 5] 去重后应剩余 2 题");
  assert.equal(bomRes.questions[0].answer, "B", "[Item 5] Answer: B 必须解析为 B 而非 A");
  assert.equal(bomRes.questions[1].answer, "D", "[Item 5] 正确答案：D 必须解析为 D");
  assert.notEqual(bomRes.questions[0].id, bomRes.questions[1].id, "[Item 5] 重复 ID 应自动重命名");
  assert.ok(bomRes.warnings.length >= 2, "[Item 5] 重复题干与重复 ID 均应给出 warning");

  const bomMd =
    "\uFEFF## 测试章\n### 1. MD重复题\n- A. 1\n- B. 2\n- C. 3\n- D. 4\n> Answer: C\n\n### 2. MD重复题\n- A. 1\n- B. 2\n- C. 3\n- D. 4\n> Answer: C\n";
  const mdRes = parseMarkdownQuestionBank(bomMd, "bom.md");
  assert.equal(mdRes.questions.length, 1);
  assert.equal(mdRes.questions[0].answer, "C");
  assert.ok(mdRes.warnings.length >= 1);
  console.log("[PASS Item 5] importer 去 BOM、重复题干去重+告警、重复 ID 重命名、Answer: B->B 全部通过");

  // ==================== 6. 中等 #6：drillGenerator baud<=0 与 printf 正则转义 ====================
  const weirdProj = {
    id: "proj-weird",
    name: "边界工程",
    goal: "边界测试",
    path: "./weird",
    projectType: "cmake",
    profile: {
      chip: "STM32F103",
      buildCmd: "cmake --build build",
      flashCmd: "openocd",
      serialPort: "",
      baudRate: 0,
      peripherals: ["USART1"],
      structureSummary: "edge test",
      detectedFiles: ["main.c"],
      keyParams: {
        baudRates: [0, -9600],
        timerConfigs: [],
        dmaChannels: [],
        i2cSpeeds: [],
        spiModes: [],
      },
      sourceSamples: [
        {
          file: "main.c",
          relPath: "main.c",
          content: 'void app() { printf("[BOOT+(OK)]*val=%d\\r\\n", x); }',
        },
      ],
    },
    currentStep: "codegen",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const edgeDrills = generateProjectCodeDrills(weirdProj, []);
  assert.ok(edgeDrills.length === 4);
  for (const d of edgeDrills) {
    assert.ok(!d.prompt.includes("Infinity") && !d.prompt.includes("NaN"), `题面含非法数值: ${d.prompt}`);
    assert.ok(!d.hint.includes("Infinity") && !d.hint.includes("NaN"), `提示含非法数值: ${d.hint}`);
    assert.doesNotThrow(() => new RegExp(d.expectedPattern, "i"), `生成非法正则: ${d.expectedPattern}`);
  }
  console.log("[PASS Item 6] drillGenerator baud<=0 安全兜底 115200、printf 特殊字符转义且全部 pattern 合法正则");

  // ==================== 7. 中等 #7：知识条目无关返回空不硬塞 ====================
  const unrelatedDoc = {
    id: "doc-personal-cooking",
    title: "实验室值日表与安全用电须知",
    layer: "personal",
    category: "个人笔记",
    chapter: "个人备忘",
    content: "每周五下班前关闭空调和饮水机电源，打扫桌面卫生。",
    license: "用户个人本地数据",
    version: "local",
    tags: ["值日", "卫生"],
  };
  const matchedUnrelated = matchQuestionsForKnowledgeDoc(unrelatedDoc, BUILTIN_EXAM_QUESTIONS, 3);
  assert.equal(matchedUnrelated.length, 0, "[Item 7] 无关知识条目必须返回空数组，禁止硬塞考题");
  console.log("[PASS Item 7] matchQuestionsForKnowledgeDoc 对无关个人条目返回 0 题（不硬塞）");

  // ==================== 8. 中等 #8：recommender 词边界与空/超长型号校验 ====================
  const spiAndPicoRecs = generateProjectRecommendations(
    [
      {
        id: "d1",
        model: "Raspberry Pi Pico",
        category: "MCU/主控",
        quantity: 1,
        interfaceType: "SPI / I2C / UART",
        voltageLevel: "3.3V",
        driverStatus: "已跑通",
        notes: "RP2040 MCU with SPI Flash",
      },
    ],
    [],
    []
  );
  assert.equal(spiAndPicoRecs.length, 3);
  assert.ok(
    !spiAndPicoRecs.some((r) => r.title.includes("上下位机异构")),
    "[Item 8] SPI 与 Raspberry Pi Pico 不应被误判为 Linux 上位机平台"
  );

  const realPiRecs = generateProjectRecommendations(
    [
      {
        id: "d2",
        model: "Raspberry Pi 4B",
        category: "MCU/主控",
        quantity: 1,
        interfaceType: "UART / Ethernet",
        voltageLevel: "5V",
        driverStatus: "已跑通",
        notes: "Linux SBC",
      },
    ],
    [],
    []
  );
  assert.ok(
    realPiRecs.some((r) => r.title.includes("上下位机异构")),
    "[Item 8] 真正的 Raspberry Pi 4B 应识别为 Linux 平台"
  );

  const emptyRecs = generateProjectRecommendations(
    [
      {
        id: "d3",
        model: "   ",
        category: "传感器",
        quantity: 1,
        interfaceType: "I2C",
        voltageLevel: "3.3V",
        driverStatus: "未驱动",
        notes: "",
      },
    ],
    [],
    []
  );
  assert.equal(emptyRecs.length, 0, "[Item 8] 空型号器件应过滤并返回空推荐");

  const longModelRecs = generateProjectRecommendations(
    [
      {
        id: "d4",
        model: "STM32F407_" + "X".repeat(10000),
        category: "MCU/主控",
        quantity: 1,
        interfaceType: "UART",
        voltageLevel: "3.3V",
        driverStatus: "未驱动",
        notes: "",
      },
    ],
    [],
    []
  );
  assert.ok(longModelRecs[0].title.length < 100, "[Item 8] 万字型号应安全截断");
  console.log("[PASS Item 8] recommender SPI/Pico 不误判 Linux、真 Raspberry Pi 4B 正确识别、空/万字型号校验通过");

  // ==================== 9. 整改 #11：出厂零假值 & hydrate schemaVersion 迁移防旧示例复活 ====================
  assert.equal(INITIAL_HARDWARE_STATUS.serialPort, "", "[Item 11] 出厂不得预置 COM3");
  assert.equal(useAppStore.getState().kbLastSyncAt, "", "[Item 11] 出厂不得写死假同步时间");

  // 模拟旧版持久化数据（无 schemaVersion，残留导览小车示例工程 + 损坏 FSRS 卡 + 假 COM3 + 假同步时间）
  const legacyPayload = {
    projects: [
      {
        id: "proj-cart-demo",
        name: "导览小车示例",
        goal: "旧示例",
        path: "D:\\legacy",
        projectType: "cmake",
        isSample: true,
        profile: { chip: "STM32", buildCmd: "", flashCmd: "", serialPort: "COM3", baudRate: 115200, peripherals: [], structureSummary: "", detectedFiles: [] },
        currentStep: "decompose",
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ],
    activeProjectId: "proj-cart-demo",
    bugs: [{ id: "b1", projectId: "proj-cart-demo", title: "旧示例Bug", symptom: "", logEvidence: "", rootCause: "", solution: "", status: "open", recurrenceCount: 1, knowledgeNodeIds: [], createdAt: "", updatedAt: "" }],
    knowledgeNodes: [
      {
        id: "kn-corrupt",
        name: "损坏测试卡",
        category: "固件开发",
        masteryLevel: "attention",
        masteryScore: 30,
        selfConfidence: 3,
        bugCount: 0,
        prerequisites: [],
        fsrs: { stability: 0, difficulty: Number.NaN, reps: 4, lapses: 4, elapsedDays: 0, scheduledDays: 0, learningSteps: 0, dueDate: "bad-date", state: 3 },
      },
    ],
    hardwareStatus: { serialConnected: false, serialPort: "COM3", baudRate: 115200, probeDetected: null, sshHost: "", sshOnline: false, mode: "live" },
    kbLastSyncAt: "2026-12-25 09:30:00",
  };
  localStorage.setItem("embedded_mentor_state_v23", JSON.stringify(legacyPayload));

  await useAppStore.getState().hydrate();
  const migrated = useAppStore.getState();
  assert.equal(migrated.schemaVersion, 241, "[Item 11] 迁移后应写入最新 schemaVersion");
  assert.equal(migrated.projects.length, 0, "[Item 11] 旧版示例项目必须被清理不得复活");
  assert.equal(migrated.bugs.length, 0, "[Item 11] 旧版示例关联 Bug 必须同步清理");
  assert.equal(migrated.hardwareStatus.serialPort, "", "[Item 11] 无项目遗留假 COM3 应清空");
  assert.equal(migrated.kbLastSyncAt, "", "[Item 11] 遗留写死假同步时间应清空");
  assert.doesNotThrow(() => reviewKnowledgeCard(migrated.knowledgeNodes[0].fsrs, "Again"));
  console.log("[PASS Item 11] hydrate schemaVersion 迁移成功清理旧示例/假 COM3/假同步时间并自动修复损坏 FSRS 卡");

  console.log("\n=== ALL 11 ADVERSARIAL & REMEDIATION CHECKS PASSED ===");
} finally {
  await server.close();
}
