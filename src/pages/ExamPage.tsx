import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  FileUp,
  Flag,
  GitFork,
  GraduationCap,
  Layers,
  ListChecks,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/common/MarkdownRenderer";
import { BUILTIN_EXAM_QUESTIONS, EXAM_CHAPTERS } from "@/data/examBank";
import {
  IMPORT_FORMAT_GUIDE,
  parseQuestionBankAuto,
  SAMPLE_JSON_TEMPLATE,
  SAMPLE_MARKDOWN_TEMPLATE,
} from "@/lib/examImporter";
import {
  buildDailyPracticeQueue,
  buildMockExamPaper,
  type ScheduledExamItem,
} from "@/lib/examScheduler";
import { formatDueShort, getCardRetrievabilityPct } from "@/lib/fsrsEngine";
import {
  isTauriRuntime,
  nativeExportTextFile,
  nativePickOpenFile,
  nativeReadTextFile,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type {
  DrillExercise,
  ExamAnswerLetter,
  ExamDifficulty,
  ExamQuestion,
  FsrsRatingLabel,
  MockExamSessionRecord,
} from "@/types/models";

const LETTERS: ExamAnswerLetter[] = ["A", "B", "C", "D"];

type ExamTab = "daily" | "chapter" | "mock" | "wrong" | "import";

interface InstantFeedback {
  selected: ExamAnswerLetter;
  isCorrect: boolean;
  fsrsRating: FsrsRatingLabel;
  elapsedSec: number;
  isHighConfidenceBlindSpot: boolean;
  generatedDrill: DrillExercise | null;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

async function downloadTextFile(
  filename: string,
  content: string,
  filter = "所有文件 (*.*)|*.*",
  mime = "text/plain;charset=utf-8"
): Promise<{ saved: boolean; path?: string }> {
  return nativeExportTextFile(filename, content, filter, mime);
}

export function ExamPage() {
  const customQuestions = useAppStore((s) => s.customQuestions);
  const examAttempts = useAppStore((s) => s.examAttempts);
  const wrongQuestions = useAppStore((s) => s.wrongQuestions);
  const mockExamSessions = useAppStore((s) => s.mockExamSessions);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const examFocusTab = useAppStore((s) => s.examFocusTab);
  const examFocusQuestionIds = useAppStore((s) => s.examFocusQuestionIds);
  const examFocusChapterId = useAppStore((s) => s.examFocusChapterId);

  const submitExamAnswer = useAppStore((s) => s.submitExamAnswer);
  const submitMockExam = useAppStore((s) => s.submitMockExam);
  const importCustomQuestions = useAppStore((s) => s.importCustomQuestions);
  const clearCustomQuestions = useAppStore((s) => s.clearCustomQuestions);
  const updateWrongQuestion = useAppStore((s) => s.updateWrongQuestion);
  const clearExamFocusQuestions = useAppStore((s) => s.clearExamFocusQuestions);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const allQuestions = useMemo(
    () => [...customQuestions, ...BUILTIN_EXAM_QUESTIONS],
    [customQuestions]
  );
  const questionById = useMemo(
    () => new Map(allQuestions.map((q) => [q.id, q])),
    [allQuestions]
  );

  const [activeTab, setActiveTab] = useState<ExamTab>(examFocusTab ?? "daily");

  // 同步外部跳转焦点（例如从今日驾驶每日计划、错题图谱或知识文库跳转过来）
  useEffect(() => {
    setActiveTab(examFocusTab ?? "daily");
  }, [examFocusTab, examFocusQuestionIds, examFocusChapterId]);

  // 统计
  const openWrongs = useMemo(
    () => wrongQuestions.filter((w) => w.status === "open"),
    [wrongQuestions]
  );
  const highConfBlindSpots = useMemo(
    () =>
      openWrongs
        .filter((w) => w.highConfidenceMistake)
        .sort((a, b) => b.recurrenceCount - a.recurrenceCount),
    [openWrongs]
  );

  const attemptedIdSet = useMemo(
    () => new Set(examAttempts.map((a) => a.questionId)),
    [examAttempts]
  );
  const correctIdSet = useMemo(() => {
    const map = new Map<string, boolean>();
    // examAttempts 按时间倒序，取最新一次作答状态
    for (let i = examAttempts.length - 1; i >= 0; i--) {
      map.set(examAttempts[i].questionId, examAttempts[i].isCorrect);
    }
    const set = new Set<string>();
    map.forEach((ok, qid) => {
      if (ok) set.add(qid);
    });
    return set;
  }, [examAttempts]);

  // ==================== 1. 每日一练状态 ====================
  const [dailyLimit, setDailyLimit] = useState<number>(10);
  const [dailyRefreshTick, setDailyRefreshTick] = useState(0);
  const [dailyIndex, setDailyIndex] = useState(0);
  const [dailyConfident, setDailyConfident] = useState(false);
  const [dailyFeedbacks, setDailyFeedbacks] = useState<Record<string, InstantFeedback>>({});
  const dailyStartRef = useRef<number>(Date.now());

  const dailyQueue: ScheduledExamItem[] = useMemo(() => {
    if (examFocusQuestionIds && examFocusQuestionIds.length > 0) {
      return examFocusQuestionIds
        .map((id) => questionById.get(id))
        .filter((q): q is ExamQuestion => Boolean(q))
        .map((q) => {
          const node = knowledgeNodes.find((n) => n.id === q.knowledgeNodeId);
          const r = node ? getCardRetrievabilityPct(node.fsrs) : 50;
          return {
            question: q,
            priority: "due",
            badge: "定向强化",
            reason: node
              ? `${node.name} · 保持率 ${r}% · ${formatDueShort(node.fsrs.dueDate)}`
              : `${q.chapterName} · ${q.knowledgeTag}`,
          };
        });
    }
    return buildDailyPracticeQueue(
      allQuestions,
      knowledgeNodes,
      examAttempts,
      wrongQuestions,
      dailyLimit
    );
    // 仅在主动切换题量、刷新或导入新题库/变更定向题单时重建队列，避免答题中途队列跳动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyLimit, dailyRefreshTick, examFocusQuestionIds, customQuestions.length]);

  const currentDailyItem = dailyQueue[dailyIndex] ?? dailyQueue[0] ?? null;

  const resetDailyQueue = () => {
    clearExamFocusQuestions();
    setDailyFeedbacks({});
    setDailyIndex(0);
    setDailyConfident(false);
    setDailyRefreshTick((n) => n + 1);
    dailyStartRef.current = Date.now();
  };

  // ==================== 2. 章节练习状态 ====================
  const chapterList = useMemo(() => {
    const customChapterNames = Array.from(
      new Map(
        customQuestions
          .filter((q) => !EXAM_CHAPTERS.some((c) => c.id === q.chapterId))
          .map((q) => [q.chapterId, q.chapterName])
      ).entries()
    );
    return [
      ...EXAM_CHAPTERS.map((c) => ({
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        description: c.description,
        syllabusWeight: c.syllabusWeight,
      })),
      ...customChapterNames.map(([id, name]) => ({
        id,
        name,
        shortName: name,
        description: "用户导入自定义章节题库",
        syllabusWeight: "自定义",
      })),
    ];
  }, [customQuestions]);

  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    examFocusChapterId ?? chapterList[0]?.id ?? "ch1-arch"
  );
  const [diffFilter, setDiffFilter] = useState<"all" | ExamDifficulty>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "unseen" | "wrong" | "imported">("all");
  const [chapterIdx, setChapterIdx] = useState(0);
  const [chapterConfident, setChapterConfident] = useState(false);
  const [chapterFeedbacks, setChapterFeedbacks] = useState<Record<string, InstantFeedback>>({});
  const chapterStartRef = useRef<number>(Date.now());

  useEffect(() => {
    if (examFocusChapterId) {
      setSelectedChapterId(examFocusChapterId);
      setChapterIdx(0);
    }
  }, [examFocusChapterId]);

  const chapterQuestions = useMemo(() => {
    const openWrongSet = new Set(openWrongs.map((w) => w.questionId));
    return allQuestions.filter((q) => {
      if (selectedChapterId !== "all" && q.chapterId !== selectedChapterId) return false;
      if (diffFilter !== "all" && q.difficulty !== diffFilter) return false;
      if (statusFilter === "unseen" && attemptedIdSet.has(q.id)) return false;
      if (statusFilter === "wrong" && !openWrongSet.has(q.id)) return false;
      if (statusFilter === "imported" && q.source === "builtin") return false;
      return true;
    });
  }, [allQuestions, selectedChapterId, diffFilter, statusFilter, attemptedIdSet, openWrongs]);

  const currentChapterQ = chapterQuestions[chapterIdx] ?? chapterQuestions[0] ?? null;

  // ==================== 3. 模拟考试状态 ====================
  const [mockPhase, setMockPhase] = useState<"setup" | "running" | "result">("setup");
  const [mockPreset, setMockPreset] = useState<"standard" | "quick" | "sprint">("quick");
  const [mockPaper, setMockPaper] = useState<ExamQuestion[]>([]);
  const [mockAnswers, setMockAnswers] = useState<Record<string, ExamAnswerLetter>>({});
  const [mockConfidence, setMockConfidence] = useState<Record<string, boolean>>({});
  const [mockFlagged, setMockFlagged] = useState<Record<string, boolean>>({});
  const [mockCurrentIdx, setMockCurrentIdx] = useState(0);
  const [mockRemainingSec, setMockRemainingSec] = useState(0);
  const [mockTotalDurationMin, setMockTotalDurationMin] = useState(45);
  const [mockStartedAt, setMockStartedAt] = useState("");
  const [latestMockResult, setLatestMockResult] = useState<MockExamSessionRecord | null>(
    mockExamSessions[0] ?? null
  );
  const [mockReviewOnlyWrong, setMockReviewOnlyWrong] = useState(false);

  const finishMockExam = () => {
    if (mockPhase !== "running" || mockPaper.length === 0) return;
    const elapsedSeconds = Math.max(1, mockTotalDurationMin * 60 - mockRemainingSec);
    const title =
      mockPreset === "standard"
        ? "嵌入式综合能力 · 标准模拟卷（75题）"
        : mockPreset === "quick"
        ? "嵌入式综合能力 · 快速模拟卷（25题）"
        : "嵌入式综合能力 · 极速模考（10题）";
    const record = submitMockExam({
      title,
      startedAt: mockStartedAt,
      durationMinutes: mockTotalDurationMin,
      elapsedSeconds,
      questions: mockPaper,
      answers: mockAnswers,
      confidenceMap: mockConfidence,
    });
    setLatestMockResult(record);
    setMockReviewOnlyWrong(false);
    setMockPhase("result");
  };

  useEffect(() => {
    if (mockPhase !== "running") return;
    const timer = window.setInterval(() => {
      setMockRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mockPhase]);

  useEffect(() => {
    if (mockPhase === "running" && mockRemainingSec === 0 && mockPaper.length > 0) {
      finishMockExam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mockRemainingSec, mockPhase]);

  const startMockExam = (preset: "standard" | "quick" | "sprint") => {
    const count = preset === "standard" ? 75 : preset === "quick" ? 25 : 10;
    const mins = preset === "standard" ? 150 : preset === "quick" ? 45 : 15;
    const paper = buildMockExamPaper(allQuestions, count);
    setMockPreset(preset);
    setMockPaper(paper);
    setMockAnswers({});
    setMockConfidence({});
    setMockFlagged({});
    setMockCurrentIdx(0);
    setMockTotalDurationMin(mins);
    setMockRemainingSec(mins * 60);
    setMockStartedAt(new Date().toISOString().slice(0, 19).replace("T", " "));
    setMockPhase("running");
  };

  // ==================== 4. 错题本编辑状态 ====================
  const [editingReasonId, setEditingReasonId] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");

  // ==================== 5. 导入题库状态 ====================
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [importNotice, setImportNotice] = useState<{
    type: "ok" | "error";
    text: string;
    warnings?: string[];
  } | null>(null);
  const [showGuide, setShowGuide] = useState(true);

  const runImportText = (raw: string, fileName: string) => {
    try {
      const parsed = parseQuestionBankAuto(raw, fileName);
      if (parsed.questions.length === 0) {
        setImportNotice({
          type: "error",
          text: "未解析出有效题目，请检查选项与答案格式。",
          warnings: parsed.warnings,
        });
        return;
      }
      const { added, skipped } = importCustomQuestions(parsed.questions);
      setImportNotice({
        type: "ok",
        text: `成功导入 ${added} 道 ${parsed.format.toUpperCase()} 题目${skipped > 0 ? `（自动跳过重复题干 ${skipped} 题）` : ""}！已自动纳入章节练习、每日一练 FSRS 调度与模拟考试。`,
        warnings: parsed.warnings,
      });
      setPasteText("");
    } catch (err) {
      setImportNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleTriggerFileImport = async () => {
    if (!isTauriRuntime()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const picked = await nativePickOpenFile(
        "选择自定义题库文件（Markdown / JSON）",
        "题库文件 (*.md;*.markdown;*.json;*.txt)|*.md;*.markdown;*.json;*.txt|所有文件 (*.*)|*.*"
      );
      if (!picked) return;
      const text = await nativeReadTextFile(picked);
      const fileName = picked.split(/[\\/]/).pop() || picked;
      runImportText(text, fileName);
    } catch (err) {
      setImportNotice({
        type: "error",
        text: `读取题库文件失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      runImportText(text, file.name);
    } catch (err) {
      setImportNotice({
        type: "error",
        text: `读取题库文件失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // ==================== 公共即时答题处理 ====================
  const handleInstantSelect = (
    mode: "daily" | "chapter",
    question: ExamQuestion,
    letter: ExamAnswerLetter
  ) => {
    const isDaily = mode === "daily";
    const feedbackMap = isDaily ? dailyFeedbacks : chapterFeedbacks;
    if (feedbackMap[question.id]) return; // 已判卷

    const startMs = isDaily ? dailyStartRef.current : chapterStartRef.current;
    const elapsedSec = Math.max(1, (Date.now() - startMs) / 1000);
    const confidentBefore = isDaily ? dailyConfident : chapterConfident;

    const res = submitExamAnswer({
      question,
      selected: letter,
      confidentBefore,
      elapsedSec,
      mode,
    });

    const fb: InstantFeedback = {
      selected: letter,
      isCorrect: res.isCorrect,
      fsrsRating: res.fsrsRating,
      elapsedSec,
      isHighConfidenceBlindSpot: res.isHighConfidenceBlindSpot,
      generatedDrill: res.generatedDrill,
    };

    if (isDaily) {
      setDailyFeedbacks((prev) => ({ ...prev, [question.id]: fb }));
    } else {
      setChapterFeedbacks((prev) => ({ ...prev, [question.id]: fb }));
    }
  };

  const renderQuestionRunner = (params: {
    mode: "daily" | "chapter";
    question: ExamQuestion;
    index: number;
    total: number;
    badge?: string;
    reason?: string;
    confident: boolean;
    setConfident: (v: boolean) => void;
    feedback?: InstantFeedback;
    onPrev: () => void;
    onNext: () => void;
  }) => {
    const {
      mode,
      question,
      index,
      total,
      badge,
      reason,
      confident,
      setConfident,
      feedback,
      onPrev,
      onNext,
    } = params;
    const linkedNode = knowledgeNodes.find((n) => n.id === question.knowledgeNodeId);
    const retrievability = linkedNode ? getCardRetrievabilityPct(linkedNode.fsrs) : null;

    return (
      <section className="blueprint-card space-y-5 p-6">
        {/* 题目头部元信息 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3.5 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-data font-semibold text-[var(--accent)]">
              {index + 1} / {total}
            </span>
            {badge && (
              <span className="rounded-[var(--radius-xs)] bg-[var(--accent-soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--accent)]">
                {badge}
              </span>
            )}
            <span className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[12px]">
              {question.difficulty}
            </span>
            <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
              {question.dimension} · {question.knowledgeTag}
            </span>
            {question.source !== "builtin" && (
              <span className="rounded-[var(--radius-xs)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[12px] text-[var(--accent)]">
                {question.sourceLabel ?? "用户导入"}
              </span>
            )}
          </div>
          <div className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
            {linkedNode
              ? `FSRS 保持率 ${retrievability}% · 到期 ${formatDueShort(linkedNode.fsrs.dueDate)}`
              : "新知识点 · 作答后自动建 FSRS 卡"}
          </div>
        </div>

        {/* 调度来历说明 */}
        {reason && (
          <div className="rounded-[var(--radius-xs)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[13px] text-[var(--text-secondary)]">
            调度来历：{reason}
          </div>
        )}

        {/* 题干 */}
        <div className="text-[15.5px] font-medium leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
          {question.stem}
        </div>

        {/* 答题前信心标记（高置信盲区检测开关） */}
        {!feedback && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[13px]">
            <label className="flex cursor-pointer items-center gap-2 select-none">
              <input
                type="checkbox"
                checked={confident}
                onChange={(e) => setConfident(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span className="font-medium text-[var(--text-primary)]">
                这题我有把握
              </span>
              <span className="text-[var(--text-muted)]">
                （若标记有把握却答错，将自动标为「高置信盲区」并置顶提醒）
              </span>
            </label>
            <span className="font-mono-data text-[12px] text-[var(--text-muted)]">
              机器即时判卷 · 零 Token
            </span>
          </div>
        )}

        {/* 四个选项 */}
        <div className="space-y-2.5">
          {question.options.map((opt, idx) => {
            const letter = LETTERS[idx];
            const isSelected = feedback?.selected === letter;
            const isAnswer = question.answer === letter;
            let borderColor = "var(--border-default)";
            let bgColor = "var(--bg-surface)";
            if (feedback) {
              if (isAnswer) {
                borderColor = "var(--status-pass)";
                bgColor = "var(--status-pass-soft)";
              } else if (isSelected && !feedback.isCorrect) {
                borderColor = "var(--status-fail)";
                bgColor = "var(--status-fail-soft)";
              }
            }
            return (
              <button
                key={letter}
                type="button"
                disabled={Boolean(feedback)}
                onClick={() => handleInstantSelect(mode, question, letter)}
                style={{ borderColor, backgroundColor: bgColor }}
                className={`flex w-full items-start gap-3 rounded-[var(--radius-xs)] border px-4 py-3 text-left text-[14px] transition-colors ${
                  feedback
                    ? "cursor-default"
                    : "cursor-pointer hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                }`}
              >
                <span className="font-mono-data mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[13px] font-semibold">
                  {letter}
                </span>
                <span className="flex-1 leading-relaxed text-[var(--text-primary)]">{opt}</span>
                {feedback && isAnswer && (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-pass)]" />
                )}
                {feedback && isSelected && !feedback.isCorrect && (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-fail)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* 即时判卷反馈 + FSRS 卡片更新 + 错题图谱与源码攻坚联动 */}
        {feedback && (
          <div className="space-y-3 border-t border-[var(--border-default)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold">
                {feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-[var(--status-pass)]" />
                    <span className="text-[var(--status-pass)]">回答正确！</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-[var(--status-fail)]" />
                    <span className="text-[var(--status-fail)]">
                      回答错误（你选 {feedback.selected} · 正确答案 {question.answer}）
                    </span>
                  </>
                )}
              </div>
              <span className="font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                用时 {feedback.elapsedSec.toFixed(1)}s · FSRS 评分 [{feedback.fsrsRating}] · 已同步画像与计划
              </span>
            </div>

            {feedback.isHighConfidenceBlindSpot && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xs)] border px-3.5 py-2.5 text-[13.5px]"
                style={{
                  borderColor: "var(--status-fail)",
                  backgroundColor: "var(--status-fail-soft)",
                }}
              >
                <span className="flex items-center gap-2 font-medium text-[var(--status-fail)]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  已识别为「高置信盲区」（自评有把握却答错），已置顶至错题图谱与每日计划！
                </span>
                <button
                  onClick={() => setActivePage("bug-graph")}
                  className="btn-secondary !py-1"
                >
                  前往错题图谱
                </button>
              </div>
            )}

            {!feedback.isCorrect && !feedback.isHighConfidenceBlindSpot && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[13px] text-[var(--text-secondary)]">
                <span>已自动沉淀进错题图谱（知识点：{question.knowledgeTag}），FSRS 评 Again 安排尽快复习。</span>
                <button
                  onClick={() => setActivePage("bug-graph")}
                  className="btn-ghost !py-1 !text-[var(--accent)]"
                >
                  查看错题图谱 <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* 错题联动工程源码攻坚题 */}
            {feedback.generatedDrill && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xs)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-[13.5px]">
                <div className="flex items-start gap-2.5">
                  <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">
                      错题已联动你的真实工程代码，自动生成 1 道源码攻坚题！
                    </div>
                    <div className="mt-0.5 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                      命中源码：{feedback.generatedDrill.sourceFile} · {feedback.generatedDrill.knowledgeNodeName}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setActivePage("capability")}
                  className="btn-primary !py-1.5"
                >
                  <span>去能力攻坚</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* 解析区 */}
            <div className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 text-[14px] leading-relaxed">
              <div className="mb-1.5 font-semibold text-[var(--text-primary)]">答案解析</div>
              <p className="m-0 text-[var(--text-secondary)] whitespace-pre-wrap">
                {question.explanation}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2 font-mono-data text-[12px] text-[var(--text-muted)]">
                <span>章节：{question.chapterName}</span>
                <span>·</span>
                <span>标签：{question.tags.map((t) => `#${t}`).join(" ")}</span>
              </div>
            </div>
          </div>
        )}

        {/* 底部切题控制 */}
        <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-4">
          <button
            onClick={onPrev}
            disabled={index <= 0}
            className="btn-secondary"
          >
            上一题
          </button>
          <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
            {question.id}
          </span>
          <button
            onClick={onNext}
            disabled={index >= total - 1}
            className="btn-primary"
          >
            <span>下一题</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      {/* 隐藏题库文件选择器 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.json,.txt"
        onChange={(e) => void handleFileImport(e)}
        className="hidden"
      />

      {/* 页头 + 核心指标 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">嵌入刷题</h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            内置嵌入式核心知识题库（内置 {BUILTIN_EXAM_QUESTIONS.length} 题
            {customQuestions.length > 0 ? ` + 已导入 ${customQuestions.length} 题` : ""}）· 机器即时判卷 · 实时驱动 FSRS 卡片、能力攻坚与每日计划
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono-data text-[13px]">
          <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1">
            累计作答 {examAttempts.length}
          </span>
          <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1">
            待攻克错题 {openWrongs.length}
          </span>
          {highConfBlindSpots.length > 0 && (
            <span
              className="rounded-[var(--radius-xs)] border px-2.5 py-1 font-semibold"
              style={{
                borderColor: "var(--status-fail)",
                backgroundColor: "var(--status-fail-soft)",
                color: "var(--status-fail)",
              }}
            >
              高置信盲区 {highConfBlindSpots.length}
            </span>
          )}
        </div>
      </div>

      {/* 高置信盲区置顶提醒条（始终可见，强化防盲区闭环） */}
      {highConfBlindSpots.length > 0 && (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border px-4 py-3 text-[13.5px]"
          style={{
            borderColor: "var(--status-fail)",
            backgroundColor: "var(--status-fail-soft)",
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]" />
            <div>
              <span className="font-semibold text-[var(--status-fail)]">
                高置信盲区置顶提醒（{highConfBlindSpots.length} 题）：
              </span>
              <span className="text-[var(--text-primary)]">
                你在{" "}
                {Array.from(new Set(highConfBlindSpots.map((w) => w.knowledgeTag)))
                  .slice(0, 3)
                  .join("、")}{" "}
                曾标记「有把握」却答错，建议优先重练清零。
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setActiveTab("wrong");
              }}
              className="btn-secondary !py-1"
            >
              查看盲区错题
            </button>
            <button
              onClick={() => setActivePage("bug-graph")}
              className="btn-ghost !py-1"
            >
              <GitFork className="h-3.5 w-3.5" />
              <span>错题图谱</span>
            </button>
          </div>
        </section>
      )}

      {/* 五大功能标签页 */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["daily", "每日一练（FSRS 调度）", Sparkles],
            ["chapter", "章节练习", Layers],
            ["mock", "模拟考试", GraduationCap],
            ["wrong", `错题本 (${openWrongs.length})`, BookMarked],
            ["import", `导入题库 (${customQuestions.length})`, FileUp],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={
              activeTab === id
                ? "btn-primary"
                : "btn-secondary"
            }
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ==================== TAB 1：每日一练 ==================== */}
      {activeTab === "daily" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-[13.5px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                {examFocusQuestionIds?.length
                  ? `来自每日计划 / 图谱的定向题单（${dailyQueue.length} 题）`
                  : `今日 FSRS 混合题单（到期复习题 + 薄弱知识点新题 · ${dailyQueue.length} 题）`}
              </span>
              <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                本轮已答 {Object.keys(dailyFeedbacks).length}/{dailyQueue.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {!examFocusQuestionIds?.length && (
                <select
                  value={dailyLimit}
                  onChange={(e) => {
                    setDailyLimit(Number(e.target.value));
                    setDailyIndex(0);
                    setDailyFeedbacks({});
                  }}
                  className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[13px]"
                >
                  {[5, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      每轮 {n} 题
                    </option>
                  ))}
                </select>
              )}
              <button onClick={resetDailyQueue} className="btn-secondary !py-1">
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{examFocusQuestionIds?.length ? "切回默认每日一练" : "重抽一轮"}</span>
              </button>
            </div>
          </div>

          {/* 题号速览条 */}
          {dailyQueue.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {dailyQueue.map((item, idx) => {
                const fb = dailyFeedbacks[item.question.id];
                const isCur = idx === dailyIndex;
                return (
                  <button
                    key={item.question.id}
                    onClick={() => {
                      setDailyIndex(idx);
                      setDailyConfident(false);
                      dailyStartRef.current = Date.now();
                    }}
                    className="font-mono-data h-8 min-w-[34px] cursor-pointer rounded-[var(--radius-xs)] border px-2 text-[12.5px]"
                    style={{
                      borderColor: isCur
                        ? "var(--accent)"
                        : fb
                        ? fb.isCorrect
                          ? "var(--status-pass)"
                          : "var(--status-fail)"
                        : "var(--border-default)",
                      backgroundColor: fb
                        ? fb.isCorrect
                          ? "var(--status-pass-soft)"
                          : "var(--status-fail-soft)"
                        : isCur
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)",
                    }}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          )}

          {currentDailyItem ? (
            renderQuestionRunner({
              mode: "daily",
              question: currentDailyItem.question,
              index: dailyIndex,
              total: dailyQueue.length,
              badge: currentDailyItem.badge,
              reason: currentDailyItem.reason,
              confident: dailyConfident,
              setConfident: setDailyConfident,
              feedback: dailyFeedbacks[currentDailyItem.question.id],
              onPrev: () => {
                setDailyIndex((i) => Math.max(0, i - 1));
                setDailyConfident(false);
                dailyStartRef.current = Date.now();
              },
              onNext: () => {
                setDailyIndex((i) => Math.min(dailyQueue.length - 1, i + 1));
                setDailyConfident(false);
                dailyStartRef.current = Date.now();
              },
            })
          ) : (
            <div className="blueprint-card p-8 text-center text-[14px] text-[var(--text-muted)]">
              题库暂无可调度题目，请先导入题目或刷新。
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2：章节练习 ==================== */}
      {activeTab === "chapter" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 左侧章节目录 */}
          <aside className="blueprint-card max-h-[680px] divide-y divide-[var(--border-subtle)] overflow-y-auto px-3.5 py-2 lg:col-span-4">
            <button
              onClick={() => {
                setSelectedChapterId("all");
                setChapterIdx(0);
                setChapterConfident(false);
                chapterStartRef.current = Date.now();
              }}
              className={`w-full cursor-pointer py-3 text-left ${
                selectedChapterId === "all" ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
              }`}
            >
              <div className="flex items-center justify-between text-[14px] font-semibold">
                <span>全部章节综合</span>
                <span className="font-mono-data text-[12px] text-[var(--text-muted)]">
                  {allQuestions.length} 题
                </span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                内置 8 大纲章节 + 自定义导入题库全集
              </div>
            </button>

            {chapterList.map((ch) => {
              const qs = allQuestions.filter((q) => q.chapterId === ch.id);
              const done = qs.filter((q) => attemptedIdSet.has(q.id)).length;
              const ok = qs.filter((q) => correctIdSet.has(q.id)).length;
              const active = selectedChapterId === ch.id;
              return (
                <button
                  key={ch.id}
                  onClick={() => {
                    setSelectedChapterId(ch.id);
                    setChapterIdx(0);
                    setChapterConfident(false);
                    chapterStartRef.current = Date.now();
                  }}
                  className={`w-full cursor-pointer py-3 text-left transition-colors ${
                    active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[13.5px] font-semibold">
                    <span className="truncate">{ch.name}</span>
                    <span className="shrink-0 font-mono-data text-[12px] text-[var(--text-muted)]">
                      {done}/{qs.length}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                    <span className="truncate">{ch.description}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono-data text-[11.5px] text-[var(--text-muted)]">
                    <span>权重 {ch.syllabusWeight}</span>
                    <span>{done > 0 ? `正确率 ${Math.round((ok / done) * 100)}%` : "尚未作答"}</span>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* 右侧筛选 + 刷题卡片 */}
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={diffFilter}
                  onChange={(e) => {
                    setDiffFilter(e.target.value as "all" | ExamDifficulty);
                    setChapterIdx(0);
                  }}
                  className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                >
                  <option value="all">难度：全部 (L1–L4)</option>
                  <option value="L1">L1 基础概念</option>
                  <option value="L2">L2 核心考点</option>
                  <option value="L3">L3 工程进阶</option>
                  <option value="L4">L4 深度综合</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as "all" | "unseen" | "wrong" | "imported");
                    setChapterIdx(0);
                  }}
                  className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                >
                  <option value="all">范围：全部题目</option>
                  <option value="unseen">仅看未做新题</option>
                  <option value="wrong">仅看未攻克错题</option>
                  <option value="imported">仅看用户导入题库 ({customQuestions.length})</option>
                </select>
              </div>
              <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                命中 {chapterQuestions.length} 题
              </span>
            </div>

            {currentChapterQ ? (
              renderQuestionRunner({
                mode: "chapter",
                question: currentChapterQ,
                index: Math.min(chapterIdx, chapterQuestions.length - 1),
                total: chapterQuestions.length,
                confident: chapterConfident,
                setConfident: setChapterConfident,
                feedback: chapterFeedbacks[currentChapterQ.id],
                onPrev: () => {
                  setChapterIdx((i) => Math.max(0, i - 1));
                  setChapterConfident(false);
                  chapterStartRef.current = Date.now();
                },
                onNext: () => {
                  setChapterIdx((i) => Math.min(chapterQuestions.length - 1, i + 1));
                  setChapterConfident(false);
                  chapterStartRef.current = Date.now();
                },
              })
            ) : (
              <div className="blueprint-card p-10 text-center text-[14px] text-[var(--text-secondary)]">
                当前筛选条件下没有匹配题目，请放宽难度或范围筛选。
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3：模拟考试 ==================== */}
      {activeTab === "mock" && (
        <div className="space-y-5">
          {mockPhase === "setup" && (
            <>
              <section className="blueprint-card space-y-5 p-6">
                <div className="border-b border-[var(--border-default)] pb-4">
                  <h2 className="section-title m-0">嵌入式综合能力模拟考试</h2>
                  <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                    按嵌入式 8 大核心知识章节权重抽题（同步融合你的自定义导入题库），限时作答、交卷机器自动出分（75 分制 / 45 分及格线）、逐题完整解析并自动回写 FSRS 卡片与错题图谱。
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {(
                    [
                      [
                        "standard",
                        "标准全真卷",
                        "75 题 · 150 分钟",
                        "覆盖全部 8 大核心章节的标准综合测验，45 分（60%）及格。",
                      ],
                      [
                        "quick",
                        "快速模考卷",
                        "25 题 · 45 分钟",
                        "按章节比例等比缩放，适合日常整块时间检验薄弱章节。",
                      ],
                      [
                        "sprint",
                        "10 题速测卷",
                        "10 题 · 15 分钟",
                        "轻量限时摸底，快速出分、生成逐题解析并刷新能力画像。",
                      ],
                    ] as const
                  ).map(([id, title, spec, desc]) => (
                    <div
                      key={id}
                      className="flex flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[15px] font-semibold">{title}</span>
                          <span className="font-mono-data text-[12px] text-[var(--accent)]">
                            {spec}
                          </span>
                        </div>
                        <p className="m-0 text-[13px] text-[var(--text-secondary)]">{desc}</p>
                      </div>
                      <button
                        onClick={() => startMockExam(id)}
                        className={id === "quick" ? "btn-primary mt-4 w-full" : "btn-secondary mt-4 w-full"}
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>开始本场考试</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* 历史模考记录 */}
              {mockExamSessions.length > 0 && (
                <section className="blueprint-card space-y-3 p-5">
                  <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
                    <h2 className="section-title m-0">历史模拟考试成绩</h2>
                    <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                      共 {mockExamSessions.length} 场
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
                    {mockExamSessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <div className="font-medium">{sess.title}</div>
                          <div className="font-mono-data text-[12px] text-[var(--text-muted)]">
                            交卷：{sess.submittedAt} · 用时 {formatTimer(sess.elapsedSeconds)} · 答对{" "}
                            {sess.correctCount}/{sess.totalCount}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className="font-mono-data text-[16px] font-semibold"
                            style={{
                              color: sess.passed ? "var(--status-pass)" : "var(--status-fail)",
                            }}
                          >
                            {sess.score}/75 ({sess.scorePct}%) · {sess.passed ? "及格" : "未及格"}
                          </span>
                          <button
                            onClick={() => {
                              setLatestMockResult(sess);
                              setMockPaper(
                                sess.questionIds
                                  .map((id) => questionById.get(id))
                                  .filter((q): q is ExamQuestion => Boolean(q))
                              );
                              setMockPhase("result");
                            }}
                            className="btn-secondary !py-1"
                          >
                            查看逐题解析
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {mockPhase === "running" && mockPaper[mockCurrentIdx] && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* 左侧答题区 */}
              <div className="space-y-4 lg:col-span-8">
                <section className="blueprint-card space-y-5 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3.5">
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="font-mono-data font-semibold text-[var(--accent)]">
                        第 {mockCurrentIdx + 1} / {mockPaper.length} 题
                      </span>
                      <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-data text-[12px]">
                        {mockPaper[mockCurrentIdx].difficulty}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {mockPaper[mockCurrentIdx].chapterName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          setMockFlagged((prev) => ({
                            ...prev,
                            [mockPaper[mockCurrentIdx].id]: !prev[mockPaper[mockCurrentIdx].id],
                          }))
                        }
                        className={
                          mockFlagged[mockPaper[mockCurrentIdx].id]
                            ? "btn-secondary !border-[var(--status-warn)] !text-[var(--status-warn)] !py-1"
                            : "btn-ghost !py-1"
                        }
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span>{mockFlagged[mockPaper[mockCurrentIdx].id] ? "已标疑" : "标记疑难"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-[15.5px] font-medium leading-relaxed whitespace-pre-wrap">
                    {mockPaper[mockCurrentIdx].stem}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={Boolean(mockConfidence[mockPaper[mockCurrentIdx].id])}
                      onChange={(e) =>
                        setMockConfidence((prev) => ({
                          ...prev,
                          [mockPaper[mockCurrentIdx].id]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span>这题我有把握（交卷后若答错将记为高置信盲区）</span>
                  </label>

                  <div className="space-y-2.5">
                    {mockPaper[mockCurrentIdx].options.map((opt, idx) => {
                      const letter = LETTERS[idx];
                      const selected = mockAnswers[mockPaper[mockCurrentIdx].id] === letter;
                      return (
                        <button
                          key={letter}
                          type="button"
                          onClick={() =>
                            setMockAnswers((prev) => ({
                              ...prev,
                              [mockPaper[mockCurrentIdx].id]: letter,
                            }))
                          }
                          style={{
                            borderColor: selected ? "var(--accent)" : "var(--border-default)",
                            backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-surface)",
                          }}
                          className="flex w-full cursor-pointer items-start gap-3 rounded-[var(--radius-xs)] border px-4 py-3 text-left text-[14px] hover:border-[var(--accent)]"
                        >
                          <span className="font-mono-data mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[13px] font-semibold">
                            {letter}
                          </span>
                          <span className="flex-1 leading-relaxed">{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-4">
                    <button
                      onClick={() => setMockCurrentIdx((i) => Math.max(0, i - 1))}
                      disabled={mockCurrentIdx <= 0}
                      className="btn-secondary"
                    >
                      上一题
                    </button>
                    {mockCurrentIdx < mockPaper.length - 1 ? (
                      <button
                        onClick={() => setMockCurrentIdx((i) => i + 1)}
                        className="btn-primary"
                      >
                        下一题
                      </button>
                    ) : (
                      <button onClick={finishMockExam} className="btn-primary">
                        交卷并自动出分
                      </button>
                    )}
                  </div>
                </section>
              </div>

              {/* 右侧倒计时与答题卡 */}
              <aside className="blueprint-card flex flex-col justify-between space-y-5 p-5 lg:col-span-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
                    <span className="flex items-center gap-1.5 text-[14px] font-semibold">
                      <Clock className="h-4 w-4 text-[var(--accent)]" />
                      剩余时间
                    </span>
                    <span
                      className="font-mono-data text-[20px] font-semibold"
                      style={{
                        color: mockRemainingSec < 300 ? "var(--status-fail)" : "var(--text-primary)",
                      }}
                    >
                      {formatTimer(mockRemainingSec)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
                    <span>已作答</span>
                    <span className="font-mono-data">
                      {Object.keys(mockAnswers).length} / {mockPaper.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {mockPaper.map((q, idx) => {
                      const answered = Boolean(mockAnswers[q.id]);
                      const flagged = Boolean(mockFlagged[q.id]);
                      const cur = idx === mockCurrentIdx;
                      return (
                        <button
                          key={q.id}
                          onClick={() => setMockCurrentIdx(idx)}
                          className="font-mono-data h-8 cursor-pointer rounded-[var(--radius-xs)] border text-[12.5px]"
                          style={{
                            borderColor: cur
                              ? "var(--accent)"
                              : flagged
                              ? "var(--status-warn)"
                              : answered
                              ? "var(--status-pass)"
                              : "var(--border-default)",
                            backgroundColor: cur
                              ? "var(--accent-soft)"
                              : answered
                              ? "var(--status-pass-soft)"
                              : "var(--bg-canvas)",
                          }}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[var(--border-default)] pt-4">
                  <button onClick={finishMockExam} className="btn-primary w-full">
                    <ListChecks className="h-4 w-4" />
                    <span>提前交卷并出分</span>
                  </button>
                  <button
                    onClick={() => setMockPhase("setup")}
                    className="btn-ghost w-full"
                  >
                    放弃本场考试
                  </button>
                </div>
              </aside>
            </div>
          )}

          {mockPhase === "result" && latestMockResult && (
            <div className="space-y-5">
              {/* 成绩总览 */}
              <section className="blueprint-card space-y-5 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] pb-4">
                  <div>
                    <h2 className="section-title m-0">{latestMockResult.title} · 成绩报告</h2>
                    <div className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
                      交卷时间：{latestMockResult.submittedAt} · 耗时 {formatTimer(latestMockResult.elapsedSeconds)} · 答对{" "}
                      {latestMockResult.correctCount}/{latestMockResult.totalCount} 题
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div
                        className="font-mono-data text-[26px] font-bold leading-none"
                        style={{
                          color: latestMockResult.passed ? "var(--status-pass)" : "var(--status-fail)",
                        }}
                      >
                        {latestMockResult.score} / 75
                      </div>
                      <div className="mt-1 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                        正确率 {latestMockResult.scorePct}% · {latestMockResult.passed ? "达到及格线 (≥45)" : "未达及格线 (<45)"}
                      </div>
                    </div>
                    <button onClick={() => setMockPhase("setup")} className="btn-primary">
                      再考一场
                    </button>
                  </div>
                </div>

                {/* 各章节得分率拆解 */}
                <div className="space-y-2.5">
                  <div className="sub-title">各章节正确率拆解</div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {latestMockResult.chapterBreakdown.map((cb) => {
                      const pct = cb.total > 0 ? Math.round((cb.correct / cb.total) * 100) : 0;
                      return (
                        <div
                          key={cb.chapterName}
                          className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                        >
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="truncate font-medium">{cb.chapterName}</span>
                            <span className="font-mono-data text-[12.5px]">
                              {cb.correct}/{cb.total} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full"
                              style={{
                                width: `${pct}%`,
                                backgroundColor:
                                  pct >= 60 ? "var(--status-pass)" : "var(--status-fail)",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 逐题完整解析 */}
              <section className="blueprint-card space-y-4 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
                  <h2 className="section-title m-0">逐题完整解析</h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setMockReviewOnlyWrong((v) => !v)}
                      className={
                        mockReviewOnlyWrong
                          ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                          : "btn-ghost"
                      }
                    >
                      {mockReviewOnlyWrong ? "正在仅看错题/未答" : "只看错题与未答"}
                    </button>
                    <button
                      onClick={() => setActivePage("bug-graph")}
                      className="btn-secondary"
                    >
                      <GitFork className="h-3.5 w-3.5" />
                      <span>查看错题图谱</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-default)]">
                  {latestMockResult.questionIds
                    .map((id, idx) => ({ q: questionById.get(id), idx }))
                    .filter((item): item is { q: ExamQuestion; idx: number } => Boolean(item.q))
                    .filter(({ q }) => {
                      if (!mockReviewOnlyWrong) return true;
                      return latestMockResult.answers[q.id] !== q.answer;
                    })
                    .map(({ q, idx }) => {
                      const userAns = latestMockResult.answers[q.id];
                      const ok = userAns === q.answer;
                      const blind = !ok && Boolean(latestMockResult.confidenceMap[q.id]);
                      return (
                        <div key={q.id} className="space-y-2.5 py-4 text-[14px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono-data font-semibold">第 {idx + 1} 题</span>
                              <span className="font-mono-data text-[12px] text-[var(--text-muted)]">
                                {q.difficulty} · {q.knowledgeTag}
                              </span>
                              {blind && (
                                <span
                                  className="rounded-[var(--radius-xs)] px-2 py-0.5 text-[12px] font-medium"
                                  style={{
                                    backgroundColor: "var(--status-fail-soft)",
                                    color: "var(--status-fail)",
                                  }}
                                >
                                  高置信盲区
                                </span>
                              )}
                            </div>
                            <span
                              className="font-mono-data text-[13px] font-semibold"
                              style={{
                                color: ok ? "var(--status-pass)" : "var(--status-fail)",
                              }}
                            >
                              你的答案：{userAns ?? "未答"} · 正确答案：{q.answer}（{ok ? "正确" : "错误"}）
                            </span>
                          </div>
                          <p className="m-0 font-medium text-[var(--text-primary)]">{q.stem}</p>
                          <div className="grid grid-cols-1 gap-1.5 text-[13.5px] md:grid-cols-2">
                            {q.options.map((opt, oi) => {
                              const l = LETTERS[oi];
                              const isRight = l === q.answer;
                              const isWrongPick = l === userAns && !ok;
                              return (
                                <div
                                  key={l}
                                  className="rounded-[var(--radius-xs)] border px-3 py-1.5"
                                  style={{
                                    borderColor: isRight
                                      ? "var(--status-pass)"
                                      : isWrongPick
                                      ? "var(--status-fail)"
                                      : "var(--border-subtle)",
                                    backgroundColor: isRight
                                      ? "var(--status-pass-soft)"
                                      : isWrongPick
                                      ? "var(--status-fail-soft)"
                                      : "var(--bg-canvas)",
                                  }}
                                >
                                  <span className="font-mono-data mr-1.5 font-semibold">{l}.</span>
                                  <span>{opt}</span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="rounded-[var(--radius-xs)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[13.5px] text-[var(--text-secondary)]">
                            <span className="font-semibold text-[var(--text-primary)]">解析：</span>
                            {q.explanation}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4：错题本与盲区 ==================== */}
      {activeTab === "wrong" && (
        <section className="blueprint-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
            <div>
              <h2 className="section-title m-0">错题本与高置信盲区置顶</h2>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                每道错题均自动挂载到「错题图谱」并关联 FSRS 卡片；若当前工程包含对应代码，已自动生成源码攻坚题。
              </p>
            </div>
            <button onClick={() => setActivePage("bug-graph")} className="btn-primary">
              <GitFork className="h-4 w-4" />
              <span>打开错题图谱视图</span>
            </button>
          </div>

          {wrongQuestions.length === 0 ? (
            <div className="py-10 text-center text-[14px] text-[var(--text-muted)]">
              暂无错题记录。开始「每日一练」「章节练习」或「模拟考试」后，错题会自动沉淀到这里与错题图谱。
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-default)]">
              {[...wrongQuestions]
                .sort((a, b) => {
                  if (a.status !== b.status) return a.status === "open" ? -1 : 1;
                  if (a.highConfidenceMistake !== b.highConfidenceMistake) {
                    return a.highConfidenceMistake ? -1 : 1;
                  }
                  return b.recurrenceCount - a.recurrenceCount;
                })
                .map((w) => {
                  const isEditing = editingReasonId === w.id;
                  return (
                    <div key={w.id} className="space-y-2.5 py-4 text-[14px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {w.highConfidenceMistake && w.status === "open" && (
                            <span
                              className="rounded-[var(--radius-xs)] px-2 py-0.5 text-[12px] font-semibold"
                              style={{
                                backgroundColor: "var(--status-fail-soft)",
                                color: "var(--status-fail)",
                              }}
                            >
                              高置信盲区置顶
                            </span>
                          )}
                          <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-data text-[12px]">
                            {w.difficulty}
                          </span>
                          <span className="font-semibold text-[var(--accent)]">
                            {w.knowledgeTag}
                          </span>
                          <span className="font-mono-data text-[12.5px] text-[var(--text-muted)]">
                            复现 ×{w.recurrenceCount} · 错选 {w.lastWrongAnswer} / 正解 {w.correctAnswer}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {w.linkedDrillId && (
                            <button
                              onClick={() => setActivePage("capability")}
                              className="btn-secondary !py-1 !text-[var(--accent)]"
                            >
                              <Code2 className="h-3.5 w-3.5" />
                              <span>源码攻坚题</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              useAppStore.getState().openExamWithFocus({
                                tab: "daily",
                                questionIds: [w.questionId],
                              });
                              setDailyFeedbacks({});
                              setDailyIndex(0);
                              setActiveTab("daily");
                            }}
                            className="btn-secondary !py-1"
                          >
                            重练此题
                          </button>
                          <button
                            onClick={() =>
                              updateWrongQuestion(w.id, {
                                status: w.status === "resolved" ? "open" : "resolved",
                              })
                            }
                            className="btn-ghost !py-1"
                          >
                            {w.status === "resolved" ? "已攻克（重开）" : "标为已攻克"}
                          </button>
                        </div>
                      </div>

                      <p
                        className={`m-0 ${
                          w.status === "resolved"
                            ? "text-[var(--text-muted)] line-through"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {w.questionStem}
                      </p>

                      {isEditing ? (
                        <div className="flex gap-2">
                          <input
                            value={reasonDraft}
                            onChange={(e) => setReasonDraft(e.target.value)}
                            className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13.5px]"
                          />
                          <button
                            onClick={() => {
                              updateWrongQuestion(w.id, { wrongReason: reasonDraft.trim() || w.wrongReason });
                              setEditingReasonId(null);
                            }}
                            className="btn-primary !py-1"
                          >
                            保存错因
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--text-secondary)]">
                          <span>错因记录：{w.wrongReason}</span>
                          <button
                            onClick={() => {
                              setEditingReasonId(w.id);
                              setReasonDraft(w.wrongReason);
                            }}
                            className="btn-ghost !py-0.5 text-[12.5px]"
                          >
                            编辑错因
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 5：导入题库（JSON & Markdown） ==================== */}
      {activeTab === "import" && (
        <div className="space-y-5">
          <section className="blueprint-card space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
              <div>
                <h2 className="section-title m-0">导入自定义题库（JSON / Markdown）</h2>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                  导入后的题目持久化保存在本机，并与内置 343 题同等参与 FSRS 调度、每日一练、章节练习与模拟考试。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={async () => {
                    try {
                      const res = await downloadTextFile(
                        "embedded-exam-template.md",
                        SAMPLE_MARKDOWN_TEMPLATE,
                        "Markdown 模板 (*.md)|*.md|所有文件 (*.*)|*.*",
                        "text/markdown;charset=utf-8"
                      );
                      if (res.saved) {
                        setImportNotice({
                          type: "ok",
                          text: `Markdown 模板已保存至：${res.path}`,
                        });
                      }
                    } catch (err) {
                      setImportNotice({
                        type: "error",
                        text: `保存模板失败：${err instanceof Error ? err.message : String(err)}`,
                      });
                    }
                  }}
                  className="btn-secondary"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>下载 Markdown 模板</span>
                </button>
                <button
                  onClick={async () => {
                    try {
                      const res = await downloadTextFile(
                        "embedded-exam-template.json",
                        SAMPLE_JSON_TEMPLATE,
                        "JSON 模板 (*.json)|*.json|所有文件 (*.*)|*.*",
                        "application/json;charset=utf-8"
                      );
                      if (res.saved) {
                        setImportNotice({
                          type: "ok",
                          text: `JSON 模板已保存至：${res.path}`,
                        });
                      }
                    } catch (err) {
                      setImportNotice({
                        type: "error",
                        text: `保存模板失败：${err instanceof Error ? err.message : String(err)}`,
                      });
                    }
                  }}
                  className="btn-secondary"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>下载 JSON 模板</span>
                </button>
                <button
                  onClick={() => void handleTriggerFileImport()}
                  className="btn-primary"
                >
                  <FileUp className="h-4 w-4" />
                  <span>选择 .md / .json 文件导入</span>
                </button>
              </div>
            </div>

            {importNotice && (
              <div
                className="rounded-[var(--radius-xs)] border px-4 py-3 text-[13.5px]"
                style={{
                  borderColor:
                    importNotice.type === "ok" ? "var(--status-pass)" : "var(--status-fail)",
                  backgroundColor:
                    importNotice.type === "ok"
                      ? "var(--status-pass-soft)"
                      : "var(--status-fail-soft)",
                }}
              >
                <div className="font-medium">{importNotice.text}</div>
                {importNotice.warnings && importNotice.warnings.length > 0 && (
                  <ul className="mt-1.5 mb-0 pl-5 text-[12.5px] text-[var(--text-secondary)]">
                    {importNotice.warnings.slice(0, 5).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* 直接粘贴文本或一键填入示例 */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">或直接粘贴 Markdown / JSON 题库文本：</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPasteText(SAMPLE_MARKDOWN_TEMPLATE)}
                    className="btn-ghost !py-1"
                  >
                    填入 Markdown 示例（4 题）
                  </button>
                  <button
                    onClick={() => setPasteText(SAMPLE_JSON_TEMPLATE)}
                    className="btn-ghost !py-1"
                  >
                    填入 JSON 示例（2 题）
                  </button>
                </div>
              </div>
              <textarea
                rows={8}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="在此粘贴符合格式的 Markdown 或 JSON 题库文本..."
                className="font-mono-data w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[13px]"
              />
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setShowGuide((v) => !v)}
                  className="btn-ghost"
                >
                  {showGuide ? "收起格式说明" : "展开格式说明"}
                </button>
                <button
                  disabled={!pasteText.trim()}
                  onClick={() => runImportText(pasteText, "pasted-bank")}
                  className="btn-primary"
                >
                  解析并导入题库
                </button>
              </div>
            </div>

            {showGuide && (
              <div className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                <MarkdownRenderer content={IMPORT_FORMAT_GUIDE} />
              </div>
            )}
          </section>

          {/* 已导入题库列表 */}
          {customQuestions.length > 0 && (
            <section className="blueprint-card space-y-3 p-5">
              <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
                <h2 className="section-title m-0">
                  已导入的自定义题目（{customQuestions.length} 题）
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setStatusFilter("imported");
                      setSelectedChapterId("all");
                      setChapterIdx(0);
                      setActiveTab("chapter");
                    }}
                    className="btn-secondary !py-1"
                  >
                    去刷已导入题目
                  </button>
                  <button
                    onClick={clearCustomQuestions}
                    className="btn-ghost !py-1 !text-[var(--status-fail)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>清空导入题</span>
                  </button>
                </div>
              </div>
              <div className="divide-y divide-[var(--border-subtle)] text-[13.5px]">
                {customQuestions.slice(0, 20).map((q) => (
                  <div key={q.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{q.stem}</div>
                      <div className="font-mono-data text-[12px] text-[var(--text-muted)]">
                        {q.chapterName} · {q.knowledgeTag} · {q.difficulty} · 答案 {q.answer} · {q.sourceLabel}
                      </div>
                    </div>
                  </div>
                ))}
                {customQuestions.length > 20 && (
                  <div className="py-2 text-center font-mono-data text-[12.5px] text-[var(--text-muted)]">
                    仅预览前 20 题，共 {customQuestions.length} 题已全部参与调度
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
