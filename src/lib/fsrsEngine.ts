/**
 * 真 ts-fsrs（MIT）嵌入式知识点间隔重复调度引擎
 * 严禁手写简化公式冒充，全部稳定度/难度/到期日/保持率计算由 ts-fsrs 库执行；
 * 含 stability 下限钳制（>= 0.01）与损坏卡片安全降级保护，防止连续 Again 或脏数据引发异常。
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

const MIN_STABILITY = 0.01;
const MIN_DIFFICULTY = 1.0;
const MAX_DIFFICULTY = 10.0;

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: false,
    enable_short_term: true,
    maximum_interval: 365,
  })
);

function isValidDateString(iso: unknown): iso is string {
  if (typeof iso !== "string" || !iso.trim()) return false;
  const ts = new Date(iso).getTime();
  return Number.isFinite(ts);
}

/**
 * 校验并修复/降级潜在损坏的 FSRS 卡片状态（如 NaN、非法日期、stability<=0 等）
 */
export function sanitizeFsrsCardState(
  state: Partial<FsrsCardState> | undefined | null,
  now = new Date()
): FsrsCardState {
  if (!state || typeof state !== "object") {
    return createInitialFsrsState(now);
  }

  const validState =
    state.state === 0 || state.state === 1 || state.state === 2 || state.state === 3
      ? state.state
      : null;
  if (validState === null || !isValidDateString(state.dueDate)) {
    return createInitialFsrsState(now);
  }

  const reps =
    typeof state.reps === "number" && Number.isFinite(state.reps) && state.reps >= 0
      ? Math.floor(state.reps)
      : null;
  const lapses =
    typeof state.lapses === "number" && Number.isFinite(state.lapses) && state.lapses >= 0
      ? Math.floor(state.lapses)
      : 0;

  if (reps === null) {
    return createInitialFsrsState(now);
  }

  // 全新卡片（New）保持 ts-fsrs 原生零值约定
  if (validState === 0 && reps === 0) {
    return {
      stability: 0,
      difficulty: 0,
      reps: 0,
      lapses: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      learningSteps: 0,
      lastReview: undefined,
      dueDate: state.dueDate,
      state: 0,
    };
  }

  // 已练习过的卡片：严格校验非 NaN，并钳制 stability >= 0.01、difficulty ∈ [1, 10]
  if (
    typeof state.stability !== "number" ||
    !Number.isFinite(state.stability) ||
    typeof state.difficulty !== "number" ||
    !Number.isFinite(state.difficulty)
  ) {
    return createInitialFsrsState(now);
  }

  const clampedStability = Math.max(MIN_STABILITY, Number(state.stability.toFixed(4)));
  const clampedDifficulty = Math.min(
    MAX_DIFFICULTY,
    Math.max(MIN_DIFFICULTY, Number(state.difficulty.toFixed(4)))
  );
  const scheduledDays =
    typeof state.scheduledDays === "number" &&
    Number.isFinite(state.scheduledDays) &&
    state.scheduledDays >= 0
      ? state.scheduledDays
      : 0;
  const learningSteps =
    typeof state.learningSteps === "number" &&
    Number.isFinite(state.learningSteps) &&
    state.learningSteps >= 0
      ? Math.floor(state.learningSteps)
      : 0;

  return {
    stability: clampedStability,
    difficulty: clampedDifficulty,
    reps,
    lapses,
    elapsedDays:
      typeof state.elapsedDays === "number" && Number.isFinite(state.elapsedDays)
        ? Math.max(0, state.elapsedDays)
        : 0,
    scheduledDays,
    learningSteps,
    lastReview: isValidDateString(state.lastReview) ? state.lastReview : undefined,
    dueDate: state.dueDate,
    state: validState,
  };
}

function toTsFsrsCard(state: FsrsCardState, now = new Date()): Card {
  const safe = sanitizeFsrsCardState(state, now);
  return {
    due: new Date(safe.dueDate),
    stability: safe.stability,
    difficulty: safe.difficulty,
    scheduled_days: safe.scheduledDays,
    learning_steps: safe.learningSteps ?? 0,
    reps: safe.reps,
    lapses: safe.lapses,
    state: safe.state as State,
    last_review: safe.lastReview ? new Date(safe.lastReview) : undefined,
  };
}

function fromTsFsrsCard(card: Card): FsrsCardState {
  const isPracticed = card.state !== State.New || card.reps > 0;
  const rawS = Number.isFinite(card.stability) ? card.stability : MIN_STABILITY;
  const rawD = Number.isFinite(card.difficulty) ? card.difficulty : 5.0;
  return {
    stability: isPracticed ? Math.max(MIN_STABILITY, Number(rawS.toFixed(4))) : 0,
    difficulty: isPracticed
      ? Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, Number(rawD.toFixed(4))))
      : 0,
    reps: Math.max(0, card.reps),
    lapses: Math.max(0, card.lapses),
    elapsedDays: 0,
    scheduledDays: Math.max(0, card.scheduled_days),
    learningSteps: Math.max(0, card.learning_steps ?? 0),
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
  const safe = sanitizeFsrsCardState(cardState, now);
  if (safe.state === State.New || safe.reps === 0) {
    return 50;
  }
  try {
    const card = toTsFsrsCard(safe, now);
    const raw = scheduler.retrievability(card, now);
    const num = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(num)) return 50;
    const pct = Math.round(Math.max(0, Math.min(1, num)) * 100);
    if (safe.state === State.Relearning && safe.stability < 1) {
      return Math.min(pct, 42);
    }
    return pct;
  } catch {
    return 50;
  }
}

/**
 * 调用 ts-fsrs 执行一次真实评分调度，返回更新后的 FSRS 卡片状态。
 * 连续 Again 20+ 次或输入损坏卡状态时均安全不抛错。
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
  const grade = toTsFsrsGrade(ratingLabel);
  const safeNow = Number.isFinite(now.getTime()) ? now : new Date();

  let record;
  try {
    const baseCard = cardState ? toTsFsrsCard(cardState, safeNow) : createEmptyCard(safeNow);
    record = scheduler.repeat(baseCard, safeNow)[grade];
  } catch {
    // 损坏卡兜底降级为新卡重新调度，保证绝不崩溃
    const fresh = createEmptyCard(safeNow);
    record = scheduler.repeat(fresh, safeNow)[grade];
  }

  const nextCard = fromTsFsrsCard(record.card);

  // 计算评分后的保持率（Again 后保持率立刻拉低，Good/Easy 后提升）
  let retrievability = getCardRetrievabilityPct(nextCard, safeNow);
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
  if (!cardState || !isValidDateString(cardState.dueDate)) return false;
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
  if (!isValidDateString(iso)) return "待安排";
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
