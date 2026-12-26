export type PageId =
  | "dashboard"
  | "workbench"
  | "exam"
  | "experts"
  | "bug-graph"
  | "capability"
  | "knowledge"
  | "inventory"
  | "settings";

export type SettingsTabId =
  | "providers"
  | "hardware"
  | "knowledge-sync"
  | "appearance"
  | "export";

export type ThemeMode = "light" | "dark" | "system";

export type ExpertRole = "hardware" | "firmware" | "linux-ros" | "testing";

export type ProjectType =
  | "keil"
  | "stm32cubeide"
  | "cmake"
  | "platformio"
  | "esp-idf"
  | "arduino"
  | "ros2"
  | "linux-app"
  | "kicad"
  | "generic";

export type WorkflowStepId =
  | "decompose"
  | "design"
  | "codegen"
  | "build-flash"
  | "log-judge"
  | "review";

export type MasteryLevel =
  | "attention"
  | "unstable"
  | "unpracticed"
  | "learning"
  | "mastered";

export type JudgeVerdict = "PASS" | "FAIL" | "TIMEOUT" | "IDLE";

export type RiskLevel = "SAFE" | "MEDIUM" | "HIGH";

export interface ProjectSourceSample {
  file: string;
  relPath: string;
  content: string;
}

export interface ProjectKeyParams {
  clockMHz?: string;
  baudRates: number[];
  timerConfigs: string[];
  dmaChannels: string[];
  i2cSpeeds: string[];
  spiModes: string[];
}

export interface ProjectProfile {
  chip: string;
  buildCmd: string;
  flashCmd: string;
  serialPort: string;
  baudRate: number;
  peripherals: string[];
  structureSummary: string;
  detectedFiles: string[];
  keyParams?: ProjectKeyParams;
  sourceSamples?: ProjectSourceSample[];
}

export interface Project {
  id: string;
  name: string;
  goal: string;
  path: string;
  projectType: ProjectType;
  profile: ProjectProfile;
  currentStep: WorkflowStepId;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  status: "todo" | "in_progress" | "done";
  order: number;
  isTemplate?: boolean;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  milestoneId: string;
  title: string;
  acceptanceCriteria: string;
  source: "decompose" | "bug_fix" | "reinforce" | "manual";
  status: "todo" | "in_progress" | "done";
  understandingConfirmed?: boolean;
  isTemplate?: boolean;
}

export interface FaultEvidence {
  verdict: JudgeVerdict;
  signature?: string;
  fileLine?: string;
  registers?: Record<string, string>;
  summary: string;
  rawExcerpt: string;
}

export interface BugRecord {
  id: string;
  projectId: string;
  taskId?: string;
  title: string;
  symptom: string;
  logEvidence: string;
  rootCause: string;
  solution: string;
  status: "draft" | "open" | "resolved";
  recurrenceCount: number;
  knowledgeNodeIds: string[];
  manualRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FsrsCardState {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  lastReview?: string;
  dueDate: string;
  state: 0 | 1 | 2 | 3; // 0=New, 1=Learning, 2=Review, 3=Relearning
}

export type FsrsRatingLabel = "Again" | "Hard" | "Good" | "Easy";

export interface ReviewLogEntry {
  id: string;
  nodeId: string;
  nodeName: string;
  rating: FsrsRatingLabel;
  source: "log_fail" | "log_pass" | "drill" | "expert_confirm" | "manual" | "exam";
  retrievability: number; // 0-100
  stabilityAfter: number;
  dueAfter: string;
  timestamp: string;
  note?: string;
}

export interface KnowledgeNode {
  id: string;
  name: string;
  category:
    | "电路基础"
    | "固件开发"
    | "通信协议"
    | "Linux系统"
    | "ROS/导航"
    | "调试方法";
  masteryLevel: MasteryLevel;
  masteryScore: number; // 0-100 (由 FSRS 保持率实时映射)
  selfConfidence: number; // 1-5 自评把握度
  bugCount: number;
  manualChapter?: string;
  prerequisites: string[];
  fsrs: FsrsCardState;
}

export interface CapabilityDimension {
  dimension:
    | "电路基础"
    | "固件开发"
    | "通信协议"
    | "Linux系统"
    | "ROS/导航"
    | "调试方法";
  score: number | null; // null 表示该维度暂无知识卡（未测评）
  delta: number;
  cardCount: number;
}

export interface CapabilitySnapshot {
  id: string;
  date: string;
  dimensions: CapabilityDimension[];
}

export interface DailyPlanItem {
  id: string;
  title: string;
  type: "project" | "reinforce" | "fsrs_due" | "exam_due" | "exam_weak" | "custom";
  completed: boolean;
  reason: string;
  estimatedMinutes: number;
  retrievability?: number;
  linkedNodeId?: string;
  linkedProjectId?: string;
  linkedQuestionIds?: string[];
  knowledgeTag?: string;
  isCustom?: boolean;
  pinned?: boolean;
  isTemplate?: boolean;
}

export interface DailyPlan {
  id: string;
  date: string;
  maxMinutes: number;
  totalMinutes: number;
  items: DailyPlanItem[];
}

export interface DeviceItem {
  id: string;
  model: string;
  category: "MCU/主控" | "传感器" | "驱动/执行器" | "通信模块" | "电源/工具";
  quantity: number;
  interfaceType: string;
  voltageLevel: string;
  driverStatus: "已跑通" | "调试中" | "未驱动";
  notes: string;
  datasheetRef?: string;
}

export interface RecommendedProject {
  tier: "练手" | "进阶" | "挑战";
  title: string;
  goal: string;
  skillsTrained: string[];
  missingDevices: string[];
  estimatedCostCny: number;
  estimatedDays: number;
  milestones: string[];
}

export interface CitationRef {
  docTitle: string;
  chapter: string;
  snippet: string;
  sourceType: "public" | "manual" | "personal" | "log";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  expertRole: ExpertRole;
  content: string;
  citations?: CitationRef[];
  understandingPoint?: string;
  confirmedUnderstanding?: boolean;
  savedToGraph?: boolean;
  routeSource?: "auto" | "mention" | "locked";
  routeReason?: string;
  providerName?: string;
  createdAt: string;
  tokensUsed?: number;
}

export interface ProviderConfig {
  id: string;
  name: string;
  preset:
    | "deepseek"
    | "qwen"
    | "zhipu"
    | "kimi"
    | "openai"
    | "anthropic"
    | "ollama"
    | "custom";
  apiFormat: "openai" | "anthropic";
  baseUrl: string;
  model: string;
  availableModels: string[];
  isPrimary: boolean;
  hasKey: boolean;
  maskedKey: string;
  monthlyTokens: number;
  estimatedCostCny: number;
  lastTestStatus?: "idle" | "ok" | "error";
  lastTestLatencyMs?: number;
  lastTestMessage?: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  layer: "public" | "manual-index" | "personal";
  category: "协议速查" | "错误码与崩溃" | "外设范例" | "调试方法论" | "器件常识" | "芯片手册索引" | "个人笔记";
  chapter: string;
  content: string;
  sourceUrl?: string;
  sourceRepo?: string;
  license: string;
  version: string;
  chipFamily?: string;
  peripheral?: string;
  protocol?: string;
  pageNumber?: number;
  tags: string[];
}

export type DrillType =
  | "predict-serial"
  | "code-fix"
  | "param-calc"
  | "waveform-timing"
  | "manual-qa";

export interface DrillExercise {
  id: string;
  projectId?: string;
  knowledgeNodeId: string;
  knowledgeNodeName: string;
  type: DrillType;
  sourceFile?: string;
  linkedQuestionId?: string;
  prompt: string;
  contextSnippet: string;
  expectedPattern: string; // 正则或关键输出，机器判卷
  hint: string;
  manualRef: string;
  status: "pending" | "passed" | "failed";
  lastSubmission?: string;
}

export interface UsageLog {
  id: string;
  providerId: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costCny: number;
  timestamp: string;
}

export interface AuditLog {
  id: string;
  action: string;
  riskLevel: RiskLevel;
  proposer: string;
  confirmer: string;
  command: string;
  result: "APPROVED_OK" | "APPROVED_FAIL" | "REJECTED";
  timestamp: string;
}

export interface HardwareStatus {
  serialConnected: boolean;
  serialPort: string;
  baudRate: number;
  probeDetected: string | null;
  sshHost: string;
  sshOnline: boolean;
  mode: "live" | "replay";
}

export interface QuoteItem {
  text: string;
  author: string;
  tag: string;
}

/* ==================== 嵌入刷题模块（与 FSRS / 错题图谱 / 计划 / 源码攻坚打通） ==================== */

export type ExamDifficulty = "L1" | "L2" | "L3" | "L4";

export type ExamAnswerLetter = "A" | "B" | "C" | "D";

export interface ExamChapterMeta {
  id: string;
  name: string;
  shortName: string;
  description: string;
  syllabusWeight: string;
}

export interface ExamQuestion {
  id: string;
  chapterId: string;
  chapterName: string;
  stem: string;
  options: [string, string, string, string];
  answer: ExamAnswerLetter;
  explanation: string;
  knowledgeTag: string;
  knowledgeNodeId: string;
  dimension: CapabilityDimension["dimension"];
  difficulty: ExamDifficulty;
  tags: string[];
  source: "builtin" | "imported-json" | "imported-md";
  sourceLabel?: string;
}

export interface ExamAttemptRecord {
  id: string;
  questionId: string;
  selected: ExamAnswerLetter;
  isCorrect: boolean;
  confidentBefore: boolean;
  elapsedSec: number;
  mode: "chapter" | "daily" | "mock" | "knowledge";
  fsrsRating: FsrsRatingLabel;
  timestamp: string;
}

export interface WrongQuestionRecord {
  id: string;
  questionId: string;
  questionStem: string;
  chapterName: string;
  knowledgeNodeId: string;
  knowledgeTag: string;
  dimension: CapabilityDimension["dimension"];
  difficulty: ExamDifficulty;
  wrongReason: string;
  lastWrongAnswer: ExamAnswerLetter;
  correctAnswer: ExamAnswerLetter;
  recurrenceCount: number;
  highConfidenceMistake: boolean;
  status: "open" | "resolved";
  linkedDrillId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MockExamSessionRecord {
  id: string;
  title: string;
  startedAt: string;
  submittedAt: string;
  durationMinutes: number;
  elapsedSeconds: number;
  totalCount: number;
  correctCount: number;
  score: number; // 按 75 分制折算
  scorePct: number; // 百分制
  passed: boolean; // >= 60%（即 45/75）
  questionIds: string[];
  answers: Record<string, ExamAnswerLetter>;
  confidenceMap: Record<string, boolean>;
  chapterBreakdown: Array<{
    chapterName: string;
    total: number;
    correct: number;
  }>;
}
