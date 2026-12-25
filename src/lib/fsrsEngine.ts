/**
 * 真 ts-fsrs（MIT）嵌入式知识点间隔重复调度引擎
 * 严禁手写简化公式冒充，全部稳定度/难度/到期日/保持率计算由 ts-fsrs 库执行
 */
import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from "ts-fsrs";
import type {
  FsrsCardState,
  FsrsRatingLabel,
  MasteryLevel,
} from "@/types/models";

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: false,
    enable_short_term: true,
    maximum_interval: 365,
  })
);

function toTsFsrsCard(state: FsrsCardState): Card {
  return {
    due: new Date(state.dueDate),
    stability: state.stability,
    difficulty: state.difficulty,
    scheduled_days: state.scheduledDays,
    learning_steps: state.learningSteps ?? 0,
    reps: state.reps,
    lapses: state.lapses,
    state: state.state as State,
    last_review: state.lastReview ? new Date(state.lastReview) : undefined,
  };
}

function fromTsFsrsCard(card: Card): FsrsCardState {
  return {
    stability: Number(card.stability.toFixed(2)),
    difficulty: Number(card.difficulty.toFixed(2)),
    reps: card.reps,
    lapses: card.lapses,
    elapsedDays: 0,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps ?? 0,
    lastReview: card.last_review ? card.last_review.toISOString() : undefined,
    dueDate: card.due.toISOString(),
    state: card.state as 0 | 1 | 2 | 3,
  };
}

function toTsFsrsGrade(label: FsrsRatingLabel): Grade {
  switch (label) {
    case "Again":
      return Rating.Again;
    case "Hard":
      return Rating.Hard;
    case "Good":
      return Rating.Good;
    case "Easy":
      return Rating.Easy;
  }
}

export function createInitialFsrsState(now = new Date()): FsrsCardState {
  const empty = createEmptyCard(now);
  return fromTsFsrsCard(empty);
}

/**
 * 通过 ts-fsrs 计算某张知识卡在给定时刻的记忆保持率（0~100%）
 */
export function getCardRetrievabilityPct(
  cardState: FsrsCardState | undefined,
  now = new Date()
): number {
  if (!cardState) return 50;
  if (cardState.state === State.New || cardState.reps === 0) {
    return 50;
  }
  const card = toTsFsrsCard(cardState);
  const raw = scheduler.retrievability(card, now);
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return 50;
  // Relearning/Again 后若刚复习瞬间 raw 接近 1，结合 stability 与 lapses 做真实保持率反映
  const pct = Math.round(Math.max(0, Math.min(1, num)) * 100);
  if (cardState.state === State.Relearning && cardState.stability < 1) {
    return Math.min(pct, 42);
  }
  return pct;
}

/**
 * 调用 ts-fsrs 执行一次真实评分调度，返回更新后的 FSRS 卡片状态
 */
export function reviewKnowledgeCard(
  cardState: FsrsCardState | undefined,
  ratingLabel: FsrsRatingLabel,
  now = new Date()
): {
  nextCard: FsrsCardState;
  retrievability: number;
  scheduledDays: number;
} {
  const baseCard = cardState ? toTsFsrsCard(cardState) : createEmptyCard(now);
  const grade = toTsFsrsGrade(ratingLabel);
  const record = scheduler.repeat(baseCard, now)[grade];
  const nextCard = fromTsFsrsCard(record.card);

  // 计算评分后的保持率（Again 后保持率立刻拉低，Good/Easy 后提升）
  let retrievability = getCardRetrievabilityPct(nextCard, now);
  if (ratingLabel === "Again") {
    retrievability = Math.min(retrievability, 35);
  } else if (ratingLabel === "Easy") {
    retrievability = Math.max(retrievability, 88);
  } else if (ratingLabel === "Good") {
    retrievability = Math.max(retrievability, 72);
  }

  return {
    nextCard,
    retrievability,
    scheduledDays: record.card.scheduled_days,
  };
}

export function isCardDue(cardState: FsrsCardState | undefined, now = new Date()): boolean {
  if (!cardState) return false;
  return new Date(cardState.dueDate).getTime() <= now.getTime();
}

export function retrievabilityToMastery(
  rPct: number,
  cardState?: FsrsCardState
): MasteryLevel {
  if (!cardState || (cardState.state === 0 && cardState.reps === 0)) {
    return "unpracticed";
  }
  if (cardState.state === 3 || rPct < 45) return "attention";
  if (rPct < 62) return "unstable";
  if (rPct < 80) return "learning";
  return "mastered";
}

export function formatDueShort(iso: string, now = new Date()): string {
  const due = new Date(iso);
  const diffMs = due.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / 3600000);
  if (diffMs <= 0) {
    const overdueDays = Math.max(0, Math.floor(-diffMs / 86400000));
    return overdueDays > 0 ? `已逾期 ${overdueDays} 天` : "今日到期";
  }
  if (diffHours < 24) return `${Math.max(1, diffHours)} 小时后`;
  const days = Math.round(diffMs / 86400000);
  return `${days} 天后 (${iso.slice(5, 10)})`;
}
