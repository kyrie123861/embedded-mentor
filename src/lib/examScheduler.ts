/**
 * 嵌入刷题智能调度引擎：
 * 1. 每日一练：高置信盲区错题 + FSRS 到期知识点题 + 薄弱知识点新题（内置与导入题库同等参与）
 * 2. 模拟考试组卷：按 8 大核心知识章节权重比例抽取（兼容用户导入题）
 * 3. 知识文库条目联动：按芯片/外设/协议/标签匹配同知识点题目
 */
import { EXAM_CHAPTERS } from "@/data/examBank/chapters";
import {
  formatDueShort,
  getCardRetrievabilityPct,
  isCardDue,
} from "@/lib/fsrsEngine";
import type {
  ExamAttemptRecord,
  ExamQuestion,
  KnowledgeDoc,
  KnowledgeNode,
  WrongQuestionRecord,
} from "@/types/models";

export interface ScheduledExamItem {
  question: ExamQuestion;
  priority: "blind" | "due" | "weak_new" | "imported_new" | "explore";
  badge: string;
  reason: string;
}

/**
 * 构建每日一练题单：
 *   P1 高置信盲区错题置顶
 *   P2 FSRS 到期知识点复习题（dueDate <= now，按保持率升序）
 *   P3/P4 薄弱知识点新题 与 用户导入未做新题 交错抽取，并为导入题预留至少 30% 保底配额
 *   P5 跨章节均衡未做新题补齐
 */
export function buildDailyPracticeQueue(
  allQuestions: ExamQuestion[],
  knowledgeNodes: KnowledgeNode[],
  attempts: ExamAttemptRecord[],
  wrongQuestions: WrongQuestionRecord[],
  limit = 10,
  now = new Date()
): ScheduledExamItem[] {
  const result: ScheduledExamItem[] = [];
  const usedIds = new Set<string>();
  const qMap = new Map(allQuestions.map((q) => [q.id, q]));
  const nodeMap = new Map(knowledgeNodes.map((n) => [n.id, n]));
  const attemptedIds = new Set(attempts.map((a) => a.questionId));

  const pushUnique = (item: ScheduledExamItem, maxCap = limit): boolean => {
    if (result.length >= maxCap || result.length >= limit) return false;
    if (usedIds.has(item.question.id)) return false;
    usedIds.add(item.question.id);
    result.push(item);
    return true;
  };

  // 计算用户导入未做新题的保底配额（至少占每日一练 30%，如 10 题至少保留 3 题导入题）
  const importedFreshPool = allQuestions.filter(
    (q) => q.source !== "builtin" && !attemptedIds.has(q.id)
  );
  const importedTargetQuota =
    importedFreshPool.length > 0
      ? Math.min(importedFreshPool.length, Math.max(1, Math.ceil(limit * 0.3)))
      : 0;

  const countSelectedImported = () =>
    result.filter((item) => item.question.source !== "builtin").length;

  const remainingImportedReserve = () =>
    Math.max(0, importedTargetQuota - countSelectedImported());

  // P1: 高置信盲区错题置顶（为导入新题留出保底席位，除非盲区本身即为导入题）
  const highConfWrongs = [...wrongQuestions]
    .filter((w) => w.status === "open" && w.highConfidenceMistake)
    .sort((a, b) => b.recurrenceCount - a.recurrenceCount);

  for (const w of highConfWrongs) {
    const q = qMap.get(w.questionId);
    if (!q) continue;
    const isImp = q.source !== "builtin";
    const cap = isImp ? limit : Math.max(1, limit - remainingImportedReserve());
    if (result.length >= cap) continue;
    const node = nodeMap.get(q.knowledgeNodeId);
    const r = node ? getCardRetrievabilityPct(node.fsrs, now) : 35;
    pushUnique(
      {
        question: q,
        priority: "blind",
        badge: "高置信盲区",
        reason: `${q.knowledgeTag} · 曾标记有把握却答错（复现 ×${w.recurrenceCount} · 保持率 ${r}%）`,
      },
      cap
    );
  }

  // P2: FSRS 到期知识点对应的题目（优先未攻克错题与导入题，同样为导入新题留保底席位）
  const dueNodes = [...knowledgeNodes]
    .filter((n) => n.fsrs && n.fsrs.reps > 0 && isCardDue(n.fsrs, now))
    .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));

  for (const node of dueNodes) {
    if (result.length >= limit) break;
    const r = getCardRetrievabilityPct(node.fsrs, now);
    const dueText = formatDueShort(node.fsrs.dueDate, now);
    const nodeWrongIds = new Set(
      wrongQuestions
        .filter((w) => w.status === "open" && w.knowledgeNodeId === node.id)
        .map((w) => w.questionId)
    );
    const candidates = allQuestions
      .filter((q) => q.knowledgeNodeId === node.id && !usedIds.has(q.id))
      .sort((a, b) => {
        const aw = nodeWrongIds.has(a.id) ? 0 : 1;
        const bw = nodeWrongIds.has(b.id) ? 0 : 1;
        if (aw !== bw) return aw - bw;
        const aa = attemptedIds.has(a.id) ? 1 : 0;
        const ba = attemptedIds.has(b.id) ? 1 : 0;
        return aa - ba;
      });
    for (const q of candidates.slice(0, 2)) {
      const isImp = q.source !== "builtin";
      const cap = isImp ? limit : Math.max(1, limit - remainingImportedReserve());
      pushUnique(
        {
          question: q,
          priority: "due",
          badge: "FSRS 到期",
          reason: `${node.name} · 保持率 ${r}%，${dueText}`,
        },
        cap
      );
    }
  }

  // P3 & P4: 收集「薄弱知识点新题」与「导入题库未做新题」候选队列，按保底配额交错抽取
  const weakCandidates: ScheduledExamItem[] = [];
  const weakNodes = [...knowledgeNodes].sort(
    (a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now)
  );
  for (const node of weakNodes) {
    const r = getCardRetrievabilityPct(node.fsrs, now);
    const fresh = allQuestions.filter(
      (q) =>
        q.knowledgeNodeId === node.id &&
        q.source === "builtin" &&
        !attemptedIds.has(q.id) &&
        !usedIds.has(q.id)
    );
    for (const q of fresh.slice(0, 2)) {
      weakCandidates.push({
        question: q,
        priority: "weak_new",
        badge: "薄弱点新题",
        reason: `${node.name} · 保持率 ${r}%，针对性拓展新题`,
      });
    }
  }

  const importedCandidates: ScheduledExamItem[] = importedFreshPool
    .filter((q) => !usedIds.has(q.id))
    .map((q) => {
      const node = nodeMap.get(q.knowledgeNodeId);
      const r = node ? getCardRetrievabilityPct(node.fsrs, now) : null;
      return {
        question: q,
        priority: "imported_new",
        badge: "导入题库新题",
        reason: `${q.knowledgeTag}${r !== null ? ` · 保持率 ${r}%` : ""} · ${q.sourceLabel ?? "用户导入"}，纳入每日调度`,
      };
    });

  // 交错填充：优先满足导入题保底配额（>= 30%），同时与薄弱知识点新题交替出现
  let wi = 0;
  let ii = 0;
  while (
    result.length < limit &&
    (wi < weakCandidates.length || ii < importedCandidates.length)
  ) {
    const reserve = remainingImportedReserve();
    const slotsLeft = limit - result.length;

    // 若剩余槽位恰好等于导入保底需求，或轮到交错位，则抽取导入题
    if (ii < importedCandidates.length && (reserve >= slotsLeft || reserve > 0)) {
      pushUnique(importedCandidates[ii++]);
      if (result.length >= limit) break;
    }

    // 在确保不挤占导入保底配额的前提下抽取一道薄弱知识点新题
    if (wi < weakCandidates.length) {
      const cap = limit - remainingImportedReserve();
      if (result.length < cap) {
        pushUnique(weakCandidates[wi++], cap);
      } else if (ii >= importedCandidates.length) {
        pushUnique(weakCandidates[wi++]);
      } else {
        // 还有导入保底未填完，本轮跳过 weak，下一轮继续填 imported
        continue;
      }
    } else if (ii < importedCandidates.length) {
      pushUnique(importedCandidates[ii++]);
    }
  }

  // P5: 跨章节均衡未做新题补齐
  if (result.length < limit) {
    const chapterBuckets = new Map<string, ExamQuestion[]>();
    for (const q of allQuestions) {
      if (usedIds.has(q.id) || attemptedIds.has(q.id)) continue;
      const list = chapterBuckets.get(q.chapterId) ?? [];
      list.push(q);
      chapterBuckets.set(q.chapterId, list);
    }
    const keys = Array.from(chapterBuckets.keys());
    let round = 0;
    while (result.length < limit && round < 20) {
      let addedInRound = false;
      for (const k of keys) {
        const list = chapterBuckets.get(k);
        if (list && list[round]) {
          const q = list[round];
          pushUnique({
            question: q,
            priority: "explore",
            badge: "大纲新题",
            reason: `${q.chapterName} · ${q.knowledgeTag}（${q.difficulty}）`,
          });
          addedInRound = true;
        }
      }
      if (!addedInRound) break;
      round++;
    }
  }

  // 若所有题均已做过，从全库补齐
  if (result.length < limit) {
    for (const q of allQuestions) {
      if (result.length >= limit) break;
      pushUnique({
        question: q,
        priority: "explore",
        badge: "综合巩固",
        reason: `${q.chapterName} · ${q.knowledgeTag}`,
      });
    }
  }

  return result;
}

/**
 * 模拟考试抽卷：按章节比例随机抽题（支持标准 75 题 / 快速 25 题 / 体验 10 题）
 */
export function buildMockExamPaper(
  allQuestions: ExamQuestion[],
  targetCount = 75
): ExamQuestion[] {
  const count = Math.min(targetCount, allQuestions.length);
  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const byChapter = new Map<string, ExamQuestion[]>();
  for (const q of allQuestions) {
    const list = byChapter.get(q.chapterId) ?? [];
    list.push(q);
    byChapter.set(q.chapterId, list);
  }

  const weights: Record<string, number> = {
    "ch1-arch": 0.12,
    "ch2-hardware": 0.12,
    "ch3-mcu": 0.16,
    "ch4-rtos": 0.15,
    "ch5-bus": 0.14,
    "ch6-linux": 0.12,
    "ch7-se": 0.11,
    "ch8-calc": 0.08,
  };

  const picked: ExamQuestion[] = [];
  const pickedIds = new Set<string>();

  // 若有用户导入自定义章节，先抽取少量代表题
  const customQuestions = shuffle(
    allQuestions.filter((q) => !EXAM_CHAPTERS.some((c) => c.id === q.chapterId))
  );
  const customQuota = customQuestions.length > 0 ? Math.min(customQuestions.length, Math.max(1, Math.round(count * 0.1))) : 0;
  for (const q of customQuestions.slice(0, customQuota)) {
    picked.push(q);
    pickedIds.add(q.id);
  }

  // 按 8 大知识章节权重分配配额
  const remainingTarget = count - picked.length;
  for (const ch of EXAM_CHAPTERS) {
    const pool = shuffle((byChapter.get(ch.id) ?? []).filter((q) => !pickedIds.has(q.id)));
    const quota = Math.max(1, Math.round(remainingTarget * (weights[ch.id] ?? 0.12)));
    for (const q of pool.slice(0, quota)) {
      if (picked.length >= count) break;
      picked.push(q);
      pickedIds.add(q.id);
    }
  }

  // 若因四舍五入不足目标题数，从剩余池补齐
  if (picked.length < count) {
    const leftover = shuffle(allQuestions.filter((q) => !pickedIds.has(q.id)));
    for (const q of leftover) {
      if (picked.length >= count) break;
      picked.push(q);
      pickedIds.add(q.id);
    }
  }

  return picked.slice(0, count);
}

/**
 * 为知识文库条目匹配同知识点的嵌入刷题题目（用于知识文库条目底部联动刷题）
 */
export function matchQuestionsForKnowledgeDoc(
  doc: KnowledgeDoc,
  allQuestions: ExamQuestion[],
  limit = 3
): ExamQuestion[] {
  const docTokens = new Set(
    `${doc.title} ${doc.chapter} ${doc.chipFamily ?? ""} ${doc.peripheral ?? ""} ${doc.protocol ?? ""} ${doc.tags.join(" ")}`
      .toLowerCase()
      .split(/[\s,/\\()（）·:：\-_、]+/)
      .filter((t) => t.length >= 2)
  );

  const keywordWeights: Array<[RegExp, RegExp, number]> = [
    [/dma/, /dma|循环|双缓冲|idle/, 8],
    [/i2c/, /i2c|sda|scl|上拉|死锁/, 8],
    [/spi/, /spi|cpol|cpha|mosi|miso|qspi/, 8],
    [/uart|usart|串口|rs485/, /uart|usart|串口|波特率|rs-?485|流控/, 8],
    [/can/, /can|仲裁|显性|位填充/, 8],
    [/freertos|rt-thread|zephyr|rtos|任务|互斥|信号量/, /rtos|freertos|调度|互斥|信号量|优先级|死锁|内存池/, 7],
    [/ros|tf2|slam|雷达/, /ros|tf2|dds|qos|上位机/, 8],
    [/linux|devicetree|dts|驱动|内核|rk3568/, /linux|设备树|dts|驱动|epoll|udev|u-boot|中断上下半部/, 7],
    [/hardfault|cmsis|nvic|cortex|guru|fault/, /cortex-m|hardfault|cfsr|nvic|压栈|中断|vtor/, 7],
    [/tim|pwm|定时器|编码器/, /定时器|pwm|arr|psc|输入捕获|编码器/, 7],
    [/adc|dac|采样|模拟/, /adc|dac|采样|运放|滤波/, 7],
    [/lvgl|lcd|显存|屏幕/, /显存|rgb565|spi|dma|双缓冲/, 5],
    [/wdg|看门狗|低功耗|电源/, /看门狗|iwdg|wwdg|低功耗|ldo|dc-dc/, 7],
  ];

  const docText = `${doc.title} ${doc.peripheral ?? ""} ${doc.protocol ?? ""} ${doc.tags.join(" ")}`.toLowerCase();

  const scored = allQuestions.map((q) => {
    const qText = `${q.knowledgeTag} ${q.chapterName} ${q.stem} ${q.tags.join(" ")}`.toLowerCase();
    let score = 0;

    for (const [docRe, qRe, w] of keywordWeights) {
      if (docRe.test(docText) && qRe.test(qText)) {
        score += w;
      }
    }

    for (const tok of docTokens) {
      if (q.tags.some((t) => t.toLowerCase().includes(tok))) {
        score += 3;
      } else if (q.knowledgeTag.toLowerCase().includes(tok)) {
        score += 2.5;
      } else if (q.stem.toLowerCase().includes(tok)) {
        score += 1;
      }
    }

    return { q, score };
  });

  scored.sort((a, b) => b.score - a.score);
  // 严格相关性：无关个人笔记/条目直接返回空数组，严禁硬塞不相关考题
  return scored.filter((s) => s.score >= 3).slice(0, limit).map((s) => s.q);
}
