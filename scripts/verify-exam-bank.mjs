import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { BUILTIN_EXAM_QUESTIONS, EXAM_CHAPTERS } = await server.ssrLoadModule(
    "/src/data/examBank/index.ts"
  );

  const total = BUILTIN_EXAM_QUESTIONS.length;
  const diffs = { L1: 0, L2: 0, L3: 0, L4: 0 };
  const answers = { A: 0, B: 0, C: 0, D: 0 };
  const byChapter = new Map();
  const ids = new Set();
  const stems = new Set();
  let dupes = 0;

  for (const q of BUILTIN_EXAM_QUESTIONS) {
    assert.ok(!ids.has(q.id), `重复题目 ID: ${q.id}`);
    ids.add(q.id);
    if (stems.has(q.stem)) dupes++;
    stems.add(q.stem);
    assert.equal(q.options.length, 4, `${q.id} 必须包含 4 个选项`);
    assert.ok(q.options.every((o) => typeof o === "string" && o.trim().length > 0), `${q.id} 存在空选项`);
    assert.ok(["A", "B", "C", "D"].includes(q.answer), `${q.id} 非法答案 ${q.answer}`);
    diffs[q.difficulty]++;
    answers[q.answer]++;
    const stat = byChapter.get(q.chapterId) ?? { count: 0, A: 0, B: 0, C: 0, D: 0 };
    stat.count++;
    stat[q.answer]++;
    byChapter.set(q.chapterId, stat);
  }

  for (const ch of EXAM_CHAPTERS) {
    const st = byChapter.get(ch.id);
    assert.ok(st && st.count > 0, `章节 ${ch.id} 题数为 0`);
    console.log(`${ch.id}: ${st.count} 题 (A:${st.A} B:${st.B} C:${st.C} D:${st.D})`);
  }

  console.log("---");
  console.log("TOTAL QUESTIONS:", total);
  console.log("DIFFICULTY:", diffs);
  console.log("RUNTIME ANSWER DISTRIBUTION:", answers);
  console.log("DUPLICATE STEMS:", dupes);

  assert.ok(total >= 300, `题库数量 ${total} < 300`);
  assert.equal(dupes, 0, `存在 ${dupes} 道重复题干`);

  // 严格校验运行时四选项分布均在 25% ± 3% 范围内
  for (const letter of ["A", "B", "C", "D"]) {
    const pct = (answers[letter] / total) * 100;
    console.log(`  Option ${letter}: ${answers[letter]}/${total} (${pct.toFixed(2)}%)`);
    assert.ok(
      pct >= 22 && pct <= 28,
      `选项 ${letter} 占比 ${pct.toFixed(2)}% 超出 25% ± 3% 允许范围`
    );
  }

  // 验证已打破固定 4 题块（连续每 4 题不一定严格各出一次，防止排除法推第 4 题）
  let exactFourBlockCount = 0;
  let totalBlocks = 0;
  for (let i = 0; i + 4 <= total; i += 4) {
    totalBlocks++;
    const set = new Set(BUILTIN_EXAM_QUESTIONS.slice(i, i + 4).map((q) => q.answer));
    if (set.size === 4) exactFourBlockCount++;
  }
  console.log(
    `4-QUESTION BLOCK CHECK: ${exactFourBlockCount}/${totalBlocks} 组恰好四异（非机械 4 题固定块）`
  );
  assert.ok(
    exactFourBlockCount < totalBlocks * 0.6,
    `连续 4 题四异比例过高 (${exactFourBlockCount}/${totalBlocks})，存在排除法漏洞`
  );
} finally {
  await server.close();
}
