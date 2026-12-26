import { create } from "zustand";
import { BUILTIN_EXAM_QUESTIONS } from "@/data/examBank";
import {
  BASELINE_ASSESSMENT_DRILLS,
  INITIAL_HARDWARE_STATUS,
  INITIAL_KNOWLEDGE_DOCS,
  INITIAL_PROVIDERS,
} from "@/data/seedData";
import { generateCodeDrillForWrongQuestion } from "@/lib/drillGenerator";
import {
  createInitialFsrsState,
  retrievabilityToMastery,
  reviewKnowledgeCard,
  sanitizeFsrsCardState,
} from "@/lib/fsrsEngine";
import {
  buildDynamicDailyPlan,
  buildInitialDataForProject,
  computeDimensionsFromNodes,
  syncMilestonesFromTasks,
  type DailyPlanItemOverride,
} from "@/lib/projectFactory";
import {
  isTauriRuntime,
  nativeClearAppState,
  nativeDeleteProviderKey,
  nativeHasProviderKey,
  nativeLoadAppState,
  nativeSaveAppState,
  nativeSetProviderKey,
} from "@/lib/tauriBridge";
import type {
  AuditLog,
  BugRecord,
  CapabilityDimension,
  CapabilitySnapshot,
  ChatMessage,
  DailyPlan,
  DailyPlanItem,
  DeviceItem,
  DrillExercise,
  ExamAnswerLetter,
  ExamAttemptRecord,
  ExamQuestion,
  ExpertRole,
  FaultEvidence,
  FsrsRatingLabel,
  HardwareStatus,
  KnowledgeDoc,
  KnowledgeNode,
  Milestone,
  MockExamSessionRecord,
  PageId,
  Project,
  ProjectTask,
  ProviderConfig,
  RecommendedProject,
  ReviewLogEntry,
  SettingsTabId,
  ThemeMode,
  UsageLog,
  WorkflowStepId,
  WrongQuestionRecord,
} from "@/types/models";

const APP_SCHEMA_VERSION = 241;
export const APP_KB_VERSION = "2.4.8";

interface PersistedSlice {
  schemaVersion: number;
  theme: ThemeMode;
  splashEnabled: boolean;
  projects: Project[];
  activeProjectId: string;
  draftFiles: Record<string, string>;
  milestones: Milestone[];
  tasks: ProjectTask[];
  bugs: BugRecord[];
  knowledgeNodes: KnowledgeNode[];
  reviewLogs: ReviewLogEntry[];
  planMaxMinutes: number;
  capabilitySnapshots: CapabilitySnapshot[];
  dailyPlan: DailyPlan;
  customPlanItems: DailyPlanItem[];
  planItemOverrides: Record<string, DailyPlanItemOverride>;
  devices: DeviceItem[];
  knowledgeDocs: KnowledgeDoc[];
  drills: DrillExercise[];
  messages: ChatMessage[];
  providers: ProviderConfig[];
  expertModelOverrides: Partial<Record<ExpertRole, string>>;
  hardwareStatus: HardwareStatus;
  auditLogs: AuditLog[];
  usageLogs: UsageLog[];
  kbLastSyncAt: string;
  kbVersion: string;
  // 嵌入刷题模块持久化状态（出厂为空，零假数据；内置 343 题为公共资产按需合并）
  customQuestions: ExamQuestion[];
  examAttempts: ExamAttemptRecord[];
  wrongQuestions: WrongQuestionRecord[];
  mockExamSessions: MockExamSessionRecord[];
}

interface AppState extends PersistedSlice {
  activePage: PageId;
  settingsTab: SettingsTabId;
  showSplash: boolean;
  commandOpen: boolean;
  wizardOpen: boolean;
  wizardInitialMode: "manual" | "folder";
  activeExpert: ExpertRole;
  serialLogBuffer: string;
  lastJudgeEvidence: FaultEvidence | null;
  activeEditorFile: string;
  activeEditorSnippet: string;
  recentBuildOutput: string;
  examFocusTab: "chapter" | "daily" | "mock" | "wrong" | "import";
  examFocusQuestionIds: string[] | null;
  examFocusChapterId: string | null;
  hydrated: boolean;

  // Navigation & UI
  setActivePage: (page: PageId) => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  setTheme: (theme: ThemeMode) => void;
  setSplashEnabled: (enabled: boolean) => void;
  dismissSplash: () => void;
  setCommandOpen: (open: boolean) => void;
  openProjectWizard: (mode?: "manual" | "folder") => void;
  closeProjectWizard: () => void;
  setActiveExpert: (role: ExpertRole) => void;

  // Projects & Workflow
  setActiveProject: (projectId: string) => void;
  createUserProject: (
    project: Project,
    options?: { initialDevices?: Array<Omit<DeviceItem, "id">>; skipTemplate?: boolean }
  ) => void;
  deleteProject: (projectId: string) => void;
  updateProjectPath: (projectId: string, newPath: string) => void;
  updateProjectCommands: (projectId: string, buildCmd: string, flashCmd: string) => void;
  setDraftFile: (path: string, content: string) => void;
  clearProjectDrafts: (projectId: string) => void;
  adoptRecommendedProject: (rec: RecommendedProject) => void;
  setProjectStep: (projectId: string, step: WorkflowStepId) => void;
  addMilestone: (projectId: string, title: string) => Milestone;
  updateMilestone: (
    milestoneId: string,
    patch: Partial<Pick<Milestone, "title" | "status">>
  ) => void;
  deleteMilestone: (milestoneId: string) => void;
  toggleTaskStatus: (taskId: string) => void;
  addTask: (task: Omit<ProjectTask, "id">) => void;
  updateTask: (
    taskId: string,
    patch: Partial<Pick<ProjectTask, "title" | "acceptanceCriteria" | "milestoneId" | "status">>
  ) => void;
  deleteTask: (taskId: string) => void;

  // Hardware & Judge
  setSerialLogBuffer: (log: string) => void;
  appendSerialLog: (chunk: string) => void;
  setLastJudgeEvidence: (ev: FaultEvidence | null) => void;
  setEditorContext: (file: string, snippet: string) => void;
  setRecentBuildOutput: (output: string) => void;
  updateHardwareStatus: (patch: Partial<HardwareStatus>) => void;
  addAuditLog: (entry: Omit<AuditLog, "id" | "timestamp">) => void;

  // Bugs & Knowledge Graph & FSRS
  addBug: (bug: Omit<BugRecord, "id" | "createdAt" | "updatedAt">) => BugRecord;
  updateBugStatus: (bugId: string, status: BugRecord["status"]) => void;
  updateKnowledgeConfidence: (nodeId: string, confidence: number) => void;
  rateKnowledgeNode: (
    nodeId: string,
    rating: FsrsRatingLabel,
    source: ReviewLogEntry["source"],
    note?: string
  ) => void;
  recordLogPassReview: (projectId: string) => void;

  // Daily Plan & Capability & Drills
  toggleDailyPlanItem: (itemId: string) => void;
  addCustomPlanItem: (params: {
    title: string;
    estimatedMinutes: number;
    reason?: string;
    pinned?: boolean;
  }) => DailyPlanItem | null;
  updateDailyPlanItem: (
    itemId: string,
    patch: { title?: string; estimatedMinutes?: number; pinned?: boolean }
  ) => void;
  deleteDailyPlanItem: (itemId: string) => void;
  togglePinDailyPlanItem: (itemId: string) => void;
  setPlanMaxMinutes: (minutes: number) => void;
  regenerateDailyPlan: () => void;
  submitDrillAnswer: (drillId: string, answer: string, elapsedSec?: number) => boolean;
  completeBaselineAssessment: (results: Record<string, boolean>) => void;
  recalculateCapability: () => void;

  // Knowledge Base
  addPersonalDoc: (doc: Omit<KnowledgeDoc, "id" | "version">) => void;
  addPersonalDocsBulk: (docs: Array<Omit<KnowledgeDoc, "id" | "version">>) => {
    added: number;
    skippedDuplicates: number;
  };
  completeKnowledgeDrill: (params: {
    nodeId: string;
    nodeName: string;
    category: KnowledgeNode["category"];
    manualChapter: string;
    passed: boolean;
    elapsedSec?: number;
  }) => void;
  refreshLocalKnowledgeIndex: () => {
    total: number;
    publicCount: number;
    manualCount: number;
    personalCount: number;
    addedBuiltin: number;
    version: string;
  };
  syncPublicKnowledge: () => void;

  // Exam & Certification Quiz（与 FSRS / 画像 / 错题图谱 / 每日计划 / 工程源码攻坚打通）
  submitExamAnswer: (params: {
    question: ExamQuestion;
    selected: ExamAnswerLetter;
    confidentBefore: boolean;
    elapsedSec: number;
    mode: ExamAttemptRecord["mode"];
  }) => {
    isCorrect: boolean;
    fsrsRating: FsrsRatingLabel;
    generatedDrill: DrillExercise | null;
    isHighConfidenceBlindSpot: boolean;
  };
  submitMockExam: (params: {
    title: string;
    startedAt: string;
    durationMinutes: number;
    elapsedSeconds: number;
    questions: ExamQuestion[];
    answers: Record<string, ExamAnswerLetter>;
    confidenceMap: Record<string, boolean>;
  }) => MockExamSessionRecord;
  importCustomQuestions: (questions: ExamQuestion[]) => { added: number; skipped: number };
  clearCustomQuestions: () => void;
  updateWrongQuestion: (
    wrongId: string,
    patch: Partial<Pick<WrongQuestionRecord, "wrongReason" | "status">>
  ) => void;
  openExamWithFocus: (options: {
    tab?: "chapter" | "daily" | "mock" | "wrong" | "import";
    questionIds?: string[] | null;
    chapterId?: string | null;
  }) => void;
  clearExamFocusQuestions: () => void;

  // Devices
  addDevice: (device: Omit<DeviceItem, "id">) => void;
  removeDevice: (deviceId: string) => void;
  importDevicesBulk: (items: Array<Omit<DeviceItem, "id">>) => void;

  // Chat
  addChatMessage: (msg: Omit<ChatMessage, "id" | "createdAt">) => void;
  confirmMessageUnderstanding: (msgId: string) => void;
  markMessageSavedToGraph: (msgId: string) => void;

  // Providers & Usage
  setPrimaryProvider: (providerId: string) => void;
  enableLocalOllama: () => void;
  updateProviderConfig: (
    providerId: string,
    patch: Partial<ProviderConfig>
  ) => { ok: boolean; error?: string };
  saveProviderSecret: (providerId: string, rawKey: string) => Promise<void>;
  clearProviderSecret: (providerId: string) => Promise<void>;
  addCustomProvider: (params: {
    name?: string;
    baseUrl: string;
    model: string;
    apiFormat?: "openai" | "anthropic";
    apiKey?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    providerId?: string;
    promotedToPrimary?: boolean;
  }>;
  removeCustomProvider: (providerId: string) => Promise<void>;
  setExpertModelOverride: (role: ExpertRole, providerId: string | undefined) => void;
  recordTokenUsage: (providerId: string, model: string, tokens: number) => void;

  // Factory Reset
  clearAllUserData: () => void;

  // Persistence
  hydrate: () => Promise<void>;
  persist: () => void;
}

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function looksLikeApiKey(raw: string): boolean {
  const s = (raw ?? "").trim();
  if (!s) return false;
  if (/(?:^|[\s?&=/:'"])(sk-|sk-ant-|ak-|key-|ghp_|xai-|gsk_|AIza|Bearer\s)/i.test(s)) {
    return true;
  }
  if (/[?&](?:api_?key|key|token|secret)=/i.test(s)) {
    return true;
  }
  if (
    s.length >= 28 &&
    !/\s/.test(s) &&
    !/^https?:\/\//i.test(s) &&
    !/[\u4e00-\u9fa5]/.test(s) &&
    /^[A-Za-z0-9_\-.]+$/.test(s)
  ) {
    return true;
  }
  return false;
}

export function scrubKeyLikeTokens(raw: string): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  return s
    .replace(/\b(?:sk-[A-Za-z0-9_\-]{6,}|sk-ant-[A-Za-z0-9_\-]{6,}|AIza[A-Za-z0-9_\-]{10,}|ghp_[A-Za-z0-9]{10,})\b/g, "***")
    .replace(/([?&](?:api_?key|key|token|secret)=)[^&\s]+/gi, "$1***");
}

export function sanitizeProviderForStorage(
  p: ProviderConfig,
  idx: number
): ProviderConfig {
  const cleanUrl = looksLikeApiKey(p.baseUrl) ? "" : (p.baseUrl ?? "").trim();
  const cleanName =
    looksLikeApiKey(p.name) || !p.name?.trim()
      ? buildSafeProviderName("", cleanUrl, idx)
      : p.name.trim().slice(0, 40);
  const cleanModel = looksLikeApiKey(p.model) ? "" : (p.model ?? "").trim();
  const cleanAvailable = Array.isArray(p.availableModels)
    ? p.availableModels.filter((m) => m && !looksLikeApiKey(m))
    : [];
  const cleanMasked =
    p.preset === "ollama"
      ? p.hasKey
        ? "local-ollama"
        : ""
      : p.hasKey
      ? "已保存"
      : "";
  const cleanMsg = p.lastTestMessage ? scrubKeyLikeTokens(p.lastTestMessage) : undefined;
  return {
    ...p,
    name: cleanName,
    baseUrl: cleanUrl,
    model: cleanModel,
    availableModels: cleanAvailable,
    maskedKey: cleanMasked,
    lastTestMessage: cleanMsg,
  };
}

export function buildSafeProviderName(
  rawName: string | undefined,
  baseUrl: string,
  existingCount: number
): string {
  const clean = (rawName ?? "").trim().replace(/\s+/g, " ");
  if (clean && !looksLikeApiKey(clean)) {
    return clean.slice(0, 40);
  }
  try {
    const u = new URL(baseUrl.trim());
    if (u.hostname) {
      return `自定义供应商 (${u.hostname})`.slice(0, 40);
    }
  } catch {
    // ignore invalid url
  }
  return `自定义供应商 #${existingCount + 1}`;
}

function pickPersisted(s: AppState): PersistedSlice {
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    theme: s.theme,
    splashEnabled: s.splashEnabled,
    projects: s.projects,
    activeProjectId: s.activeProjectId,
    draftFiles: s.draftFiles,
    milestones: s.milestones,
    tasks: s.tasks,
    bugs: s.bugs,
    knowledgeNodes: s.knowledgeNodes,
    reviewLogs: s.reviewLogs,
    planMaxMinutes: s.planMaxMinutes,
    capabilitySnapshots: s.capabilitySnapshots,
    dailyPlan: s.dailyPlan,
    customPlanItems: s.customPlanItems,
    planItemOverrides: s.planItemOverrides,
    devices: s.devices,
    knowledgeDocs: s.knowledgeDocs,
    drills: s.drills,
    messages: s.messages,
    providers: s.providers.map((p, idx) => sanitizeProviderForStorage(p, idx)),
    expertModelOverrides: s.expertModelOverrides,
    hardwareStatus: s.hardwareStatus,
    auditLogs: s.auditLogs,
    usageLogs: s.usageLogs,
    kbLastSyncAt: s.kbLastSyncAt,
    kbVersion: APP_KB_VERSION,
    customQuestions: s.customQuestions,
    examAttempts: s.examAttempts,
    wrongQuestions: s.wrongQuestions,
    mockExamSessions: s.mockExamSessions,
  };
}

function createCleanFactorySlice(): PersistedSlice {
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    theme: "light",
    splashEnabled: true,
    projects: [],
    activeProjectId: "",
    draftFiles: {},
    milestones: [],
    tasks: [],
    bugs: [],
    knowledgeNodes: [],
    reviewLogs: [],
    planMaxMinutes: 60,
    capabilitySnapshots: [],
    dailyPlan: {
      id: `plan-${new Date().toISOString().slice(0, 10)}`,
      date: new Date().toISOString().slice(0, 10),
      maxMinutes: 60,
      totalMinutes: 0,
      items: [],
    },
    customPlanItems: [],
    planItemOverrides: {},
    devices: [],
    knowledgeDocs: INITIAL_KNOWLEDGE_DOCS,
    drills: BASELINE_ASSESSMENT_DRILLS,
    messages: [],
    providers: INITIAL_PROVIDERS,
    expertModelOverrides: {},
    hardwareStatus: INITIAL_HARDWARE_STATUS,
    auditLogs: [],
    usageLogs: [],
    kbLastSyncAt: "",
    kbVersion: APP_KB_VERSION,
    customQuestions: [],
    examAttempts: [],
    wrongQuestions: [],
    mockExamSessions: [],
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  // 干净出厂态：零预置项目、零假 Bug、零假器件、零假分数、零假对话
  ...createCleanFactorySlice(),

  activePage: "dashboard",
  settingsTab: "providers",
  showSplash: true,
  commandOpen: false,
  wizardOpen: false,
  wizardInitialMode: "manual",
  activeExpert: "firmware",
  serialLogBuffer: "",
  lastJudgeEvidence: null,
  activeEditorFile: "",
  activeEditorSnippet: "",
  recentBuildOutput: "",
  examFocusTab: "daily",
  examFocusQuestionIds: null,
  examFocusChapterId: null,
  hydrated: false,

  setActivePage: (page) => set({ activePage: page }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  setTheme: (theme) => {
    set({ theme });
    get().persist();
  },
  setSplashEnabled: (enabled) => {
    set({ splashEnabled: enabled });
    get().persist();
  },
  dismissSplash: () => set({ showSplash: false }),
  setCommandOpen: (open) => set({ commandOpen: open }),
  openProjectWizard: (mode = "manual") =>
    set({ wizardOpen: true, wizardInitialMode: mode }),
  closeProjectWizard: () => set({ wizardOpen: false }),
  setActiveExpert: (role) => set({ activeExpert: role }),

  setActiveProject: (projectId) => {
    set({ activeProjectId: projectId });
    get().regenerateDailyPlan();
    get().persist();
  },

  createUserProject: (project, options = {}) => {
    const cleanProject: Project = { ...project, isSample: false };
    const init = buildInitialDataForProject(cleanProject, {
      skipTemplate: Boolean(options.skipTemplate),
    });
    const initialDevices: DeviceItem[] = (options.initialDevices ?? []).map((d, idx) => ({
      ...d,
      id: `dev-u-${Date.now()}-${idx}`,
    }));

    set((s) => {
      const nextProjects = [cleanProject, ...s.projects];
      const nextMilestones = [...s.milestones, ...init.milestones];
      const nextTasks = [...s.tasks, ...init.tasks];
      const nextNodes = [...s.knowledgeNodes, ...init.knowledgeNodes];
      const nextDrills = [...init.drills, ...s.drills];
      const nextDevices = [...initialDevices, ...s.devices];

      const nextPlan = buildDynamicDailyPlan(
        nextProjects,
        cleanProject.id,
        nextTasks,
        nextNodes,
        s.planMaxMinutes,
        new Date(),
        {
          allQuestions: [...BUILTIN_EXAM_QUESTIONS, ...s.customQuestions],
          attempts: s.examAttempts,
          wrongQuestions: s.wrongQuestions,
        },
        {
          customItems: s.customPlanItems,
          overrides: s.planItemOverrides,
        }
      );

      return {
        projects: nextProjects,
        activeProjectId: cleanProject.id,
        milestones: nextMilestones,
        tasks: nextTasks,
        knowledgeNodes: nextNodes,
        dailyPlan: nextPlan,
        devices: nextDevices,
        drills: nextDrills,
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            action: `创建并识别项目「${cleanProject.name}」(${cleanProject.projectType})`,
            riskLevel: "SAFE",
            proposer: "工程识别器",
            confirmer: "自动放行",
            command: cleanProject.path || "manual",
            result: "APPROVED_OK",
            timestamp: nowTimestamp(),
          },
          ...s.auditLogs,
        ],
        hardwareStatus: {
          ...s.hardwareStatus,
          serialPort: cleanProject.profile.serialPort || s.hardwareStatus.serialPort,
          baudRate: cleanProject.profile.baudRate || 115200,
        },
        serialLogBuffer: "",
        lastJudgeEvidence: null,
        wizardOpen: false,
      };
    });
    get().recalculateCapability();
    get().persist();
  },

  deleteProject: (projectId) => {
    set((s) => {
      const nextProjects = s.projects.filter((p) => p.id !== projectId);
      const nextActive =
        s.activeProjectId === projectId ? (nextProjects[0]?.id ?? "") : s.activeProjectId;
      const nextTasks = s.tasks.filter((t) => t.projectId !== projectId);
      const nextMilestones = s.milestones.filter((m) => m.projectId !== projectId);
      const nextBugs = s.bugs.filter((b) => b.projectId !== projectId);
      const nextPlan = buildDynamicDailyPlan(
        nextProjects,
        nextActive,
        nextTasks,
        s.knowledgeNodes,
        s.planMaxMinutes,
        new Date(),
        {
          allQuestions: [...BUILTIN_EXAM_QUESTIONS, ...s.customQuestions],
          attempts: s.examAttempts,
          wrongQuestions: s.wrongQuestions,
        },
        {
          customItems: s.customPlanItems,
          overrides: s.planItemOverrides,
        }
      );
      return {
        projects: nextProjects,
        activeProjectId: nextActive,
        milestones: nextMilestones,
        tasks: nextTasks,
        bugs: nextBugs,
        dailyPlan: nextPlan,
      };
    });
    get().persist();
  },

  updateProjectPath: (projectId, newPath) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId
          ? { ...p, path: newPath.trim(), updatedAt: new Date().toISOString() }
          : p
      ),
    }));
    get().persist();
  },

  updateProjectCommands: (projectId, buildCmd, flashCmd) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              profile: {
                ...p.profile,
                buildCmd: buildCmd.trim(),
                flashCmd: flashCmd.trim(),
              },
              updatedAt: new Date().toISOString(),
            }
          : p
      ),
    }));
    get().persist();
  },

  setDraftFile: (path, content) => {
    set((s) => ({
      draftFiles: {
        ...s.draftFiles,
        [path]: content,
      },
    }));
    get().persist();
  },

  clearProjectDrafts: (projectId) => {
    const prefix = `draft://${projectId}/`;
    set((s) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(s.draftFiles)) {
        if (!k.startsWith(prefix)) next[k] = v;
      }
      return { draftFiles: next };
    });
    get().persist();
  },

  adoptRecommendedProject: (rec) => {
    const id = `proj-${Date.now()}`;
    const now = new Date().toISOString();
    const isEsp = rec.title.toLowerCase().includes("esp32");
    const isRos = rec.title.toLowerCase().includes("ros");
    const project: Project = {
      id,
      name: rec.title,
      goal: rec.goal,
      path: "",
      projectType: isEsp ? "platformio" : isRos ? "ros2" : "cmake",
      profile: {
        chip: isEsp ? "ESP32-S3" : isRos ? "Linux / ROS 2" : "STM32",
        buildCmd: isEsp ? "pio run" : isRos ? "colcon build" : "cmake --build build",
        flashCmd: isEsp ? "pio run -t upload" : isRos ? "ros2 launch bringup.launch.py" : "openocd ...",
        serialPort: "",
        baudRate: 115200,
        peripherals: rec.skillsTrained,
        structureSummary: `由器件仓库「${rec.tier}」推荐一键生成，预计周期 ${rec.estimatedDays} 天。`,
        detectedFiles: [],
      },
      currentStep: "decompose",
      createdAt: now,
      updatedAt: now,
    };
    get().createUserProject(project);
    set({ activePage: "workbench" });
  },

  setProjectStep: (projectId, step) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, currentStep: step, updatedAt: new Date().toISOString() } : p
      ),
    }));
    get().persist();
  },

  addMilestone: (projectId, title) => {
    const cleanTitle = title.trim();
    const existing = get().milestones.filter((m) => m.projectId === projectId);
    const nextOrder = existing.reduce((mx, m) => Math.max(mx, m.order), 0) + 1;
    const ms: Milestone = {
      id: `ms-${projectId}-${Date.now()}`,
      projectId,
      title: cleanTitle || `M${nextOrder} 新里程碑`,
      status: existing.length === 0 ? "in_progress" : "todo",
      order: nextOrder,
      isTemplate: false,
    };
    set((s) => ({
      milestones: syncMilestonesFromTasks([...s.milestones, ms], s.tasks, projectId),
    }));
    get().persist();
    return ms;
  },

  updateMilestone: (milestoneId, patch) => {
    set((s) => ({
      milestones: s.milestones.map((m) =>
        m.id === milestoneId
          ? {
              ...m,
              ...(patch.title !== undefined ? { title: patch.title.trim() || m.title, isTemplate: false } : {}),
              ...(patch.status !== undefined ? { status: patch.status } : {}),
            }
          : m
      ),
    }));
    get().persist();
  },

  deleteMilestone: (milestoneId) => {
    const target = get().milestones.find((m) => m.id === milestoneId);
    if (!target) return;
    set((s) => {
      const nextMilestones = s.milestones.filter((m) => m.id !== milestoneId);
      const fallbackMs = nextMilestones.find((m) => m.projectId === target.projectId);
      const nextTasks = s.tasks.map((t) =>
        t.milestoneId === milestoneId
          ? { ...t, milestoneId: fallbackMs?.id ?? "" }
          : t
      );
      return {
        milestones: syncMilestonesFromTasks(nextMilestones, nextTasks, target.projectId),
        tasks: nextTasks,
      };
    });
    get().regenerateDailyPlan();
    get().persist();
  },

  toggleTaskStatus: (taskId) => {
    const target = get().tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextStatus = target.status === "done" ? ("in_progress" as const) : ("done" as const);
    const planItemId = `dp-task-${taskId}`;
    set((s) => {
      const nextTasks: ProjectTask[] = s.tasks.map((t) =>
        t.id === taskId ? { ...t, status: nextStatus } : t
      );
      const nextMilestones = syncMilestonesFromTasks(s.milestones, nextTasks, target.projectId);
      return {
        tasks: nextTasks,
        milestones: nextMilestones,
        planItemOverrides: {
          ...s.planItemOverrides,
          [planItemId]: {
            ...s.planItemOverrides[planItemId],
            completed: nextStatus === "done",
          },
        },
      };
    });
    get().recalculateCapability();
    get().regenerateDailyPlan();
    get().persist();
  },

  addTask: (task) => {
    const created: ProjectTask = {
      ...task,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      isTemplate: false,
    };
    set((s) => {
      const nextTasks = [...s.tasks, created];
      return {
        tasks: nextTasks,
        milestones: syncMilestonesFromTasks(s.milestones, nextTasks, task.projectId),
      };
    });
    get().regenerateDailyPlan();
    get().persist();
  },

  updateTask: (taskId, patch) => {
    const target = get().tasks.find((t) => t.id === taskId);
    if (!target) return;
    set((s) => {
      const nextTasks = s.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              ...(patch.title !== undefined ? { title: patch.title.trim() || t.title } : {}),
              ...(patch.acceptanceCriteria !== undefined
                ? { acceptanceCriteria: patch.acceptanceCriteria.trim() }
                : {}),
              ...(patch.milestoneId !== undefined ? { milestoneId: patch.milestoneId } : {}),
              ...(patch.status !== undefined ? { status: patch.status } : {}),
              isTemplate: false,
            }
          : t
      );
      return {
        tasks: nextTasks,
        milestones: syncMilestonesFromTasks(s.milestones, nextTasks, target.projectId),
      };
    });
    get().regenerateDailyPlan();
    get().persist();
  },

  deleteTask: (taskId) => {
    const target = get().tasks.find((t) => t.id === taskId);
    if (!target) return;
    set((s) => {
      const nextTasks = s.tasks.filter((t) => t.id !== taskId);
      return {
        tasks: nextTasks,
        milestones: syncMilestonesFromTasks(s.milestones, nextTasks, target.projectId),
      };
    });
    get().regenerateDailyPlan();
    get().persist();
  },

  setSerialLogBuffer: (log) => set({ serialLogBuffer: log }),
  appendSerialLog: (chunk) =>
    set((s) => ({
      serialLogBuffer: (s.serialLogBuffer + chunk).slice(-32000),
    })),
  setLastJudgeEvidence: (ev) => set({ lastJudgeEvidence: ev }),
  setEditorContext: (file, snippet) =>
    set({ activeEditorFile: file, activeEditorSnippet: snippet }),
  setRecentBuildOutput: (output) => set({ recentBuildOutput: output }),
  updateHardwareStatus: (patch) => {
    set((s) => ({ hardwareStatus: { ...s.hardwareStatus, ...patch } }));
    get().persist();
  },

  addAuditLog: (entry) => {
    const newEntry: AuditLog = {
      ...entry,
      id: `aud-${Date.now()}`,
      timestamp: nowTimestamp(),
    };
    set((s) => ({ auditLogs: [newEntry, ...s.auditLogs].slice(0, 100) }));
    get().persist();
  },

  addBug: (bugInput) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const newBug: BugRecord = {
      ...bugInput,
      id: `bug-${Date.now().toString().slice(-4)}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const newLogs: ReviewLogEntry[] = [];

    set((s) => {
      let nodes = s.knowledgeNodes;
      let linkedIds = newBug.knowledgeNodeIds;
      const matchedCount = nodes.filter((n) => linkedIds.includes(n.id)).length;

      if (matchedCount === 0) {
        const autoNodeId = `kn-auto-${Date.now()}`;
        const initialFsrs = createInitialFsrsState(now);
        const reviewed = reviewKnowledgeCard(initialFsrs, "Again", now);
        const autoNode: KnowledgeNode = {
          id: autoNodeId,
          name: newBug.title.slice(0, 22),
          category: /dma|hardfault|timer|pwm|adc|stm32|esp32/i.test(newBug.title)
            ? "固件开发"
            : /i2c|spi|uart|can|mqtt/i.test(newBug.title)
            ? "通信协议"
            : "调试方法",
          masteryLevel: retrievabilityToMastery(reviewed.retrievability, reviewed.nextCard),
          masteryScore: reviewed.retrievability,
          selfConfidence: 3,
          bugCount: 1,
          prerequisites: [],
          fsrs: reviewed.nextCard,
        };
        nodes = [autoNode, ...nodes];
        linkedIds = [autoNodeId];
        newBug.knowledgeNodeIds = linkedIds;
        newLogs.push({
          id: `rlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          nodeId: autoNodeId,
          nodeName: autoNode.name,
          rating: "Again",
          source: "log_fail",
          retrievability: reviewed.retrievability,
          stabilityAfter: reviewed.nextCard.stability,
          dueAfter: reviewed.nextCard.dueDate,
          timestamp: nowTimestamp(),
          note: newBug.title,
        });
      } else {
        nodes = nodes.map((n) => {
          if (!linkedIds.includes(n.id)) return n;
          const reviewed = reviewKnowledgeCard(n.fsrs, "Again", now);
          newLogs.push({
            id: `rlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            nodeId: n.id,
            nodeName: n.name,
            rating: "Again",
            source: "log_fail",
            retrievability: reviewed.retrievability,
            stabilityAfter: reviewed.nextCard.stability,
            dueAfter: reviewed.nextCard.dueDate,
            timestamp: nowTimestamp(),
            note: newBug.title,
          });
          return {
            ...n,
            bugCount: n.bugCount + 1,
            masteryScore: reviewed.retrievability,
            masteryLevel: retrievabilityToMastery(reviewed.retrievability, reviewed.nextCard),
            fsrs: reviewed.nextCard,
          };
        });
      }
      return {
        bugs: [newBug, ...s.bugs],
        knowledgeNodes: nodes,
        reviewLogs: [...newLogs, ...s.reviewLogs].slice(0, 300),
      };
    });
    get().recalculateCapability();
    get().regenerateDailyPlan();
    get().persist();
    return newBug;
  },

  rateKnowledgeNode: (nodeId, rating, source, note) => {
    const now = new Date();
    set((s) => {
      const target = s.knowledgeNodes.find((n) => n.id === nodeId);
      if (!target) return s;
      const reviewed = reviewKnowledgeCard(target.fsrs, rating, now);
      const logEntry: ReviewLogEntry = {
        id: `rlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        nodeId: target.id,
        nodeName: target.name,
        rating,
        source,
        retrievability: reviewed.retrievability,
        stabilityAfter: reviewed.nextCard.stability,
        dueAfter: reviewed.nextCard.dueDate,
        timestamp: nowTimestamp(),
        note,
      };
      return {
        knowledgeNodes: s.knowledgeNodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                masteryScore: reviewed.retrievability,
                masteryLevel: retrievabilityToMastery(reviewed.retrievability, reviewed.nextCard),
                fsrs: reviewed.nextCard,
              }
            : n
        ),
        reviewLogs: [logEntry, ...s.reviewLogs].slice(0, 300),
      };
    });
    get().recalculateCapability();
    get().regenerateDailyPlan();
    get().persist();
  },

  recordLogPassReview: (projectId) => {
    const s = get();
    const projectBugs = s.bugs.filter((b) => b.projectId === projectId && b.status !== "resolved");
    const targetNodeIds = new Set<string>();
    projectBugs.forEach((b) => b.knowledgeNodeIds.forEach((id) => targetNodeIds.add(id)));
    if (targetNodeIds.size === 0 && s.knowledgeNodes.length > 0) {
      targetNodeIds.add(s.knowledgeNodes[0].id);
    }
    targetNodeIds.forEach((nid) => {
      get().rateKnowledgeNode(nid, "Good", "log_pass", "串口日志机器判卷 PASS");
    });
  },

  updateBugStatus: (bugId, status) => {
    const target = get().bugs.find((b) => b.id === bugId);
    set((s) => ({
      bugs: s.bugs.map((b) =>
        b.id === bugId ? { ...b, status, updatedAt: new Date().toISOString() } : b
      ),
    }));
    if (target && status === "resolved" && target.status !== "resolved") {
      target.knowledgeNodeIds.forEach((nid) => {
        get().rateKnowledgeNode(nid, "Good", "log_pass", `Bug 已解决：${target.title}`);
      });
    } else {
      get().persist();
    }
  },

  updateKnowledgeConfidence: (nodeId, confidence) => {
    set((s) => ({
      knowledgeNodes: s.knowledgeNodes.map((n) =>
        n.id === nodeId ? { ...n, selfConfidence: confidence } : n
      ),
    }));
    get().regenerateDailyPlan();
    get().persist();
  },

  toggleDailyPlanItem: (itemId) => {
    const target = get().dailyPlan.items.find((i) => i.id === itemId);
    if (!target) return;
    const nextCompleted = !target.completed;
    const linkedTaskId = itemId.startsWith("dp-task-")
      ? itemId.slice("dp-task-".length)
      : null;

    set((s) => {
      const linkedTask = linkedTaskId
        ? s.tasks.find((t) => t.id === linkedTaskId)
        : undefined;
      const nextTasks: ProjectTask[] = linkedTask
        ? s.tasks.map((t) =>
            t.id === linkedTaskId
              ? {
                  ...t,
                  status: nextCompleted ? ("done" as const) : ("in_progress" as const),
                }
              : t
          )
        : s.tasks;
      const nextMilestones = linkedTask
        ? syncMilestonesFromTasks(s.milestones, nextTasks, linkedTask.projectId)
        : s.milestones;

      return {
        tasks: nextTasks,
        milestones: nextMilestones,
        customPlanItems: target.isCustom
          ? s.customPlanItems.map((c) =>
              c.id === itemId ? { ...c, completed: nextCompleted } : c
            )
          : s.customPlanItems,
        planItemOverrides: target.isCustom
          ? s.planItemOverrides
          : {
              ...s.planItemOverrides,
              [itemId]: { ...s.planItemOverrides[itemId], completed: nextCompleted },
            },
        dailyPlan: {
          ...s.dailyPlan,
          items: s.dailyPlan.items.map((i) =>
            i.id === itemId ? { ...i, completed: nextCompleted } : i
          ),
        },
      };
    });
    if (target.linkedNodeId && nextCompleted) {
      get().rateKnowledgeNode(target.linkedNodeId, "Good", "manual", `完成每日计划：${target.title}`);
    } else {
      get().persist();
    }
  },

  addCustomPlanItem: ({ title, estimatedMinutes, reason, pinned = false }) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return null;
    const mins = Math.max(5, Math.min(240, Math.round(estimatedMinutes || 20)));
    const item: DailyPlanItem = {
      id: `dp-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle,
      type: "custom",
      completed: false,
      estimatedMinutes: mins,
      reason: reason?.trim() || "手动自定义计划",
      isCustom: true,
      pinned,
    };
    set((s) => ({
      customPlanItems: [item, ...s.customPlanItems],
    }));
    get().regenerateDailyPlan();
    return item;
  },

  updateDailyPlanItem: (itemId, patch) => {
    const mins =
      patch.estimatedMinutes !== undefined
        ? Math.max(5, Math.min(240, Math.round(patch.estimatedMinutes)))
        : undefined;
    const cleanTitle =
      patch.title !== undefined ? patch.title.trim() : undefined;

    set((s) => {
      const isCustom = s.customPlanItems.some((c) => c.id === itemId);
      if (isCustom) {
        return {
          customPlanItems: s.customPlanItems.map((c) =>
            c.id === itemId
              ? {
                  ...c,
                  ...(cleanTitle ? { title: cleanTitle } : {}),
                  ...(mins !== undefined ? { estimatedMinutes: mins } : {}),
                  ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
                }
              : c
          ),
        };
      }
      const prevOv = s.planItemOverrides[itemId] ?? {};
      return {
        planItemOverrides: {
          ...s.planItemOverrides,
          [itemId]: {
            ...prevOv,
            ...(cleanTitle ? { title: cleanTitle } : {}),
            ...(mins !== undefined ? { estimatedMinutes: mins } : {}),
            ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
          },
        },
      };
    });
    get().regenerateDailyPlan();
  },

  deleteDailyPlanItem: (itemId) => {
    set((s) => {
      const isCustom = s.customPlanItems.some((c) => c.id === itemId);
      if (isCustom) {
        return {
          customPlanItems: s.customPlanItems.filter((c) => c.id !== itemId),
        };
      }
      return {
        planItemOverrides: {
          ...s.planItemOverrides,
          [itemId]: { ...s.planItemOverrides[itemId], deleted: true },
        },
      };
    });
    get().regenerateDailyPlan();
  },

  togglePinDailyPlanItem: (itemId) => {
    const cur = get().dailyPlan.items.find((i) => i.id === itemId);
    if (!cur) return;
    get().updateDailyPlanItem(itemId, { pinned: !cur.pinned });
  },

  setPlanMaxMinutes: (minutes) => {
    set({ planMaxMinutes: Math.max(15, Math.min(240, minutes)) });
    get().regenerateDailyPlan();
  },

  regenerateDailyPlan: () => {
    const s = get();
    const nextPlan = buildDynamicDailyPlan(
      s.projects,
      s.activeProjectId,
      s.tasks,
      s.knowledgeNodes,
      s.planMaxMinutes,
      new Date(),
      {
        allQuestions: [...BUILTIN_EXAM_QUESTIONS, ...s.customQuestions],
        attempts: s.examAttempts,
        wrongQuestions: s.wrongQuestions,
      },
      {
        customItems: s.customPlanItems,
        overrides: s.planItemOverrides,
      }
    );
    set({ dailyPlan: nextPlan });
    get().persist();
  },

  submitDrillAnswer: (drillId, answer, elapsedSec = 30) => {
    const s = get();
    const drill = s.drills.find((d) => d.id === drillId);
    if (!drill) return false;
    let passed = false;
    try {
      const re = new RegExp(drill.expectedPattern, "i");
      passed = re.test(answer.trim());
    } catch {
      passed = answer.trim().length > 6;
    }

    set((state) => ({
      drills: state.drills.map((d) =>
        d.id === drillId
          ? { ...d, status: passed ? "passed" : "failed", lastSubmission: answer }
          : d
      ),
    }));

    const rating: FsrsRatingLabel = !passed ? "Again" : elapsedSec < 20 ? "Easy" : "Good";
    get().rateKnowledgeNode(
      drill.knowledgeNodeId,
      rating,
      "drill",
      `攻坚练习 ${passed ? "通过" : "未通过"}（用时 ${Math.round(elapsedSec)}s）`
    );
    return passed;
  },

  completeBaselineAssessment: (results) => {
    const now = new Date();
    const specs: Array<{
      id: string;
      name: string;
      category: KnowledgeNode["category"];
      passed: boolean;
    }> = [
      {
        id: "base-fw",
        name: "Cortex-M 异常与故障寄存器定位",
        category: "固件开发",
        passed: Boolean(results["base-drill-1"]),
      },
      {
        id: "base-proto",
        name: "I2C 总线死锁与 Bus Clear 恢复",
        category: "通信协议",
        passed: Boolean(results["base-drill-2"]),
      },
      {
        id: "base-debug",
        name: "串口无输出分层排查方法",
        category: "调试方法",
        passed: Boolean(results["base-drill-3"]),
      },
    ];

    const createdNodes: KnowledgeNode[] = [];
    const createdLogs: ReviewLogEntry[] = [];

    for (const sp of specs) {
      const rating: FsrsRatingLabel = sp.passed ? "Good" : "Again";
      const reviewed = reviewKnowledgeCard(createInitialFsrsState(now), rating, now);
      createdNodes.push({
        id: sp.id,
        name: sp.name,
        category: sp.category,
        masteryLevel: retrievabilityToMastery(reviewed.retrievability, reviewed.nextCard),
        masteryScore: reviewed.retrievability,
        selfConfidence: 3,
        bugCount: 0,
        prerequisites: [],
        fsrs: reviewed.nextCard,
      });
      createdLogs.push({
        id: `rlog-base-${sp.id}-${Date.now()}`,
        nodeId: sp.id,
        nodeName: sp.name,
        rating,
        source: "drill",
        retrievability: reviewed.retrievability,
        stabilityAfter: reviewed.nextCard.stability,
        dueAfter: reviewed.nextCard.dueDate,
        timestamp: nowTimestamp(),
        note: "初始摸底测评",
      });
    }

    set((s) => {
      const existingIds = new Set(s.knowledgeNodes.map((n) => n.id));
      const mergedNodes = [
        ...s.knowledgeNodes,
        ...createdNodes.filter((n) => !existingIds.has(n.id)),
      ];
      const dims = computeDimensionsFromNodes(mergedNodes, undefined, now);
      return {
        knowledgeNodes: mergedNodes,
        reviewLogs: [...createdLogs, ...s.reviewLogs].slice(0, 300),
        capabilitySnapshots: [
          ...s.capabilitySnapshots,
          { id: `snap-base-${Date.now()}`, date: now.toISOString().slice(5, 10), dimensions: dims },
        ],
      };
    });
    get().regenerateDailyPlan();
    get().persist();
  },

  recalculateCapability: () => {
    const s = get();
    if (s.knowledgeNodes.length === 0) return;
    const prev = s.capabilitySnapshots[s.capabilitySnapshots.length - 2] ?? s.capabilitySnapshots[0];
    const computed = computeDimensionsFromNodes(s.knowledgeNodes, prev?.dimensions);
    if (computed.every((d) => d.score === null)) return;

    set((state) => {
      const snaps = [...state.capabilitySnapshots];
      const todayLabel = new Date().toISOString().slice(5, 10);
      const last = snaps[snaps.length - 1];
      if (last && last.date === todayLabel) {
        snaps[snaps.length - 1] = { ...last, dimensions: computed };
      } else {
        snaps.push({ id: `snap-${Date.now()}`, date: todayLabel, dimensions: computed });
      }
      return { capabilitySnapshots: snaps.slice(-8) };
    });
  },

  addPersonalDoc: (doc) => {
    set((s) => ({
      knowledgeDocs: [
        { ...doc, id: `doc-user-${Date.now()}`, version: "local" },
        ...s.knowledgeDocs,
      ],
    }));
    get().persist();
  },

  addPersonalDocsBulk: (docs) => {
    if (docs.length === 0) return { added: 0, skippedDuplicates: 0 };
    const existing = get().knowledgeDocs;
    const seenKeys = new Set(
      existing.map((d) =>
        d.pageNumber
          ? `${(d.sourceRepo ?? "").toLowerCase()}::p${d.pageNumber}`
          : `${d.chapter.toLowerCase()}::${d.title.toLowerCase()}`
      )
    );
    const baseTs = Date.now();
    const fresh: KnowledgeDoc[] = [];
    let skippedDuplicates = 0;
    for (let idx = 0; idx < docs.length; idx++) {
      const doc = docs[idx];
      const key = doc.pageNumber
        ? `${(doc.sourceRepo ?? "").toLowerCase()}::p${doc.pageNumber}`
        : `${doc.chapter.toLowerCase()}::${doc.title.toLowerCase()}`;
      if (seenKeys.has(key)) {
        skippedDuplicates++;
        continue;
      }
      seenKeys.add(key);
      fresh.push({
        ...doc,
        id: `doc-pdf-${baseTs}-${idx}`,
        version: "pdf-local",
      });
    }
    if (fresh.length > 0) {
      set((s) => ({
        knowledgeDocs: [...fresh, ...s.knowledgeDocs],
      }));
      get().persist();
    }
    return { added: fresh.length, skippedDuplicates };
  },

  completeKnowledgeDrill: ({
    nodeId,
    nodeName,
    category,
    manualChapter,
    passed,
    elapsedSec = 30,
  }) => {
    const exists = get().knowledgeNodes.some((n) => n.id === nodeId);
    if (!exists) {
      const newNode: KnowledgeNode = {
        id: nodeId,
        name: nodeName,
        category,
        masteryLevel: passed ? "learning" : "attention",
        masteryScore: passed ? 70 : 40,
        selfConfidence: 3,
        bugCount: passed ? 0 : 1,
        manualChapter,
        prerequisites: [],
        fsrs: createInitialFsrsState(),
      };
      set((s) => ({ knowledgeNodes: [...s.knowledgeNodes, newNode] }));
    }
    const rating: FsrsRatingLabel = passed ? (elapsedSec < 20 ? "Easy" : "Good") : "Again";
    get().rateKnowledgeNode(
      nodeId,
      rating,
      "drill",
      `知识库条目联动攻坚（${passed ? "通过" : "未通过"}）`
    );
  },

  refreshLocalKnowledgeIndex: () => {
    const existing = get().knowledgeDocs;
    const personalDocs = existing.filter((d) => d.layer === "personal");
    const existingBuiltinIds = new Set(
      existing.filter((d) => d.layer !== "personal").map((d) => d.id)
    );
    const addedBuiltin = INITIAL_KNOWLEDGE_DOCS.filter(
      (d) => !existingBuiltinIds.has(d.id)
    ).length;

    // 重建统一去重后的本地索引（保留全部个人笔记与 PDF，合并最新内置开源文档与手册示例索引）
    const seen = new Set<string>();
    const merged: KnowledgeDoc[] = [];
    for (const d of [...personalDocs, ...INITIAL_KNOWLEDGE_DOCS]) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      merged.push(d);
    }

    set({
      knowledgeDocs: merged,
      kbVersion: APP_KB_VERSION,
      kbLastSyncAt: "",
    });
    get().persist();

    return {
      total: merged.length,
      publicCount: merged.filter((d) => d.layer === "public").length,
      manualCount: merged.filter((d) => d.layer === "manual-index").length,
      personalCount: merged.filter((d) => d.layer === "personal").length,
      addedBuiltin,
      version: APP_KB_VERSION,
    };
  },

  syncPublicKnowledge: () => {
    get().refreshLocalKnowledgeIndex();
  },

  submitExamAnswer: ({ question, selected, confidentBefore, elapsedSec, mode }) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const isCorrect = selected === question.answer;
    const fsrsRating: FsrsRatingLabel = !isCorrect
      ? "Again"
      : elapsedSec < 15
      ? "Easy"
      : "Good";
    const isHighConfidenceBlindSpot = !isCorrect && confidentBefore;

    const sBefore = get();
    let generatedDrill: DrillExercise | null = null;
    if (!isCorrect) {
      const alreadyExists = sBefore.drills.some(
        (d) => d.linkedQuestionId === question.id
      );
      if (!alreadyExists) {
        generatedDrill = generateCodeDrillForWrongQuestion(
          question,
          sBefore.projects,
          sBefore.activeProjectId
        );
      }
    }

    const attempt: ExamAttemptRecord = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      questionId: question.id,
      selected,
      isCorrect,
      confidentBefore,
      elapsedSec: Number(elapsedSec.toFixed(1)),
      mode,
      fsrsRating,
      timestamp: nowTimestamp(),
    };

    set((s) => {
      // 1. 确保知识点 FSRS 节点存在（支持全新用户无项目直接刷题自动建卡）
      const existingNode = s.knowledgeNodes.find((n) => n.id === question.knowledgeNodeId);
      const baseNode: KnowledgeNode = existingNode ?? {
        id: question.knowledgeNodeId,
        name: question.knowledgeTag,
        category: question.dimension,
        masteryLevel: "unpracticed",
        masteryScore: 50,
        selfConfidence: confidentBefore ? 5 : 3,
        bugCount: 0,
        manualChapter: question.chapterName,
        prerequisites: [],
        fsrs: createInitialFsrsState(now),
      };

      const reviewed = reviewKnowledgeCard(baseNode.fsrs, fsrsRating, now);
      const updatedNode: KnowledgeNode = {
        ...baseNode,
        masteryScore: reviewed.retrievability,
        masteryLevel: retrievabilityToMastery(reviewed.retrievability, reviewed.nextCard),
        selfConfidence: isHighConfidenceBlindSpot
          ? 5
          : isCorrect && confidentBefore
          ? Math.max(baseNode.selfConfidence, 4)
          : baseNode.selfConfidence,
        bugCount: isCorrect ? baseNode.bugCount : baseNode.bugCount + 1,
        fsrs: reviewed.nextCard,
      };

      const nextNodes = existingNode
        ? s.knowledgeNodes.map((n) => (n.id === updatedNode.id ? updatedNode : n))
        : [updatedNode, ...s.knowledgeNodes];

      const reviewEntry: ReviewLogEntry = {
        id: `rlog-exam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        nodeId: updatedNode.id,
        nodeName: updatedNode.name,
        rating: fsrsRating,
        source: "exam",
        retrievability: reviewed.retrievability,
        stabilityAfter: reviewed.nextCard.stability,
        dueAfter: reviewed.nextCard.dueDate,
        timestamp: nowTimestamp(),
        note: `嵌入刷题(${mode}) ${isCorrect ? "答对" : "答错"}${isHighConfidenceBlindSpot ? " · 高置信盲区" : ""} (${Math.round(elapsedSec)}s)`,
      };

      // 2. 错题进入错题图谱（复用 Bug 图谱结构：知识点节点 + 错因 + 复现次数 + 高置信盲区）
      let nextWrongs = s.wrongQuestions;
      if (!isCorrect) {
        const prevWrong = s.wrongQuestions.find((w) => w.questionId === question.id);
        const autoReason = isHighConfidenceBlindSpot
          ? `高置信盲区：答题前标记「有把握」但误选 ${selected}（正解 ${question.answer}）`
          : `误选 ${selected}（正解 ${question.answer}），需巩固「${question.knowledgeTag}」`;
        if (prevWrong) {
          nextWrongs = s.wrongQuestions.map((w) =>
            w.id === prevWrong.id
              ? {
                  ...w,
                  lastWrongAnswer: selected,
                  recurrenceCount: w.recurrenceCount + 1,
                  highConfidenceMistake: w.highConfidenceMistake || isHighConfidenceBlindSpot,
                  wrongReason: isHighConfidenceBlindSpot ? autoReason : w.wrongReason,
                  status: "open",
                  linkedDrillId: generatedDrill?.id ?? w.linkedDrillId,
                  updatedAt: nowIso,
                }
              : w
          );
        } else {
          const createdWrong: WrongQuestionRecord = {
            id: `wq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            questionId: question.id,
            questionStem: question.stem,
            chapterName: question.chapterName,
            knowledgeNodeId: question.knowledgeNodeId,
            knowledgeTag: question.knowledgeTag,
            dimension: question.dimension,
            difficulty: question.difficulty,
            wrongReason: autoReason,
            lastWrongAnswer: selected,
            correctAnswer: question.answer,
            recurrenceCount: 1,
            highConfidenceMistake: isHighConfidenceBlindSpot,
            status: "open",
            linkedDrillId: generatedDrill?.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          nextWrongs = [createdWrong, ...s.wrongQuestions];
        }
      }

      const nextDrills = generatedDrill ? [generatedDrill, ...s.drills] : s.drills;

      return {
        knowledgeNodes: nextNodes,
        reviewLogs: [reviewEntry, ...s.reviewLogs].slice(0, 400),
        examAttempts: [attempt, ...s.examAttempts].slice(0, 1000),
        wrongQuestions: nextWrongs,
        drills: nextDrills,
      };
    });

    get().recalculateCapability();
    get().regenerateDailyPlan();
    get().persist();

    return {
      isCorrect,
      fsrsRating,
      generatedDrill,
      isHighConfidenceBlindSpot,
    };
  },

  submitMockExam: ({
    title,
    startedAt,
    durationMinutes,
    elapsedSeconds,
    questions,
    answers,
    confidenceMap,
  }) => {
    const avgSec = questions.length > 0 ? Math.max(8, elapsedSeconds / questions.length) : 30;
    let correctCount = 0;
    const chapterMap = new Map<string, { total: number; correct: number }>();

    for (const q of questions) {
      const sel = answers[q.id];
      const bucket = chapterMap.get(q.chapterName) ?? { total: 0, correct: 0 };
      bucket.total += 1;
      if (sel) {
        const res = get().submitExamAnswer({
          question: q,
          selected: sel,
          confidentBefore: Boolean(confidenceMap[q.id]),
          elapsedSec: avgSec,
          mode: "mock",
        });
        if (res.isCorrect) {
          correctCount += 1;
          bucket.correct += 1;
        }
      }
      chapterMap.set(q.chapterName, bucket);
    }

    const totalCount = questions.length;
    const scorePct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    const score75 = totalCount > 0 ? Math.round((correctCount / totalCount) * 75) : 0;

    const record: MockExamSessionRecord = {
      id: `mock-${Date.now()}`,
      title,
      startedAt,
      submittedAt: nowTimestamp(),
      durationMinutes,
      elapsedSeconds,
      totalCount,
      correctCount,
      score: score75,
      scorePct,
      passed: scorePct >= 60,
      questionIds: questions.map((q) => q.id),
      answers,
      confidenceMap,
      chapterBreakdown: Array.from(chapterMap.entries()).map(([chapterName, stats]) => ({
        chapterName,
        ...stats,
      })),
    };

    set((s) => ({
      mockExamSessions: [record, ...s.mockExamSessions].slice(0, 30),
    }));
    get().persist();
    return record;
  },

  importCustomQuestions: (incoming) => {
    const existing = get().customQuestions;
    const existingStems = new Set(
      [...BUILTIN_EXAM_QUESTIONS, ...existing].map((q) => q.stem.trim())
    );
    const toAdd: ExamQuestion[] = [];
    let skipped = 0;
    for (const q of incoming) {
      const key = q.stem.trim();
      if (existingStems.has(key)) {
        skipped++;
        continue;
      }
      existingStems.add(key);
      toAdd.push(q);
    }
    if (toAdd.length > 0) {
      set((s) => ({
        customQuestions: [...toAdd, ...s.customQuestions],
      }));
      get().regenerateDailyPlan();
      get().persist();
    }
    return { added: toAdd.length, skipped };
  },

  clearCustomQuestions: () => {
    set({ customQuestions: [] });
    get().regenerateDailyPlan();
    get().persist();
  },

  updateWrongQuestion: (wrongId, patch) => {
    const prev = get().wrongQuestions.find((w) => w.id === wrongId);
    set((s) => ({
      wrongQuestions: s.wrongQuestions.map((w) =>
        w.id === wrongId
          ? { ...w, ...patch, updatedAt: new Date().toISOString() }
          : w
      ),
    }));
    if (prev && patch.status === "resolved" && prev.status !== "resolved") {
      get().rateKnowledgeNode(
        prev.knowledgeNodeId,
        "Good",
        "exam",
        `错题图谱已攻克：${prev.knowledgeTag}`
      );
    } else {
      get().persist();
    }
  },

  openExamWithFocus: ({ tab = "daily", questionIds = null, chapterId = null }) => {
    set({
      activePage: "exam",
      examFocusTab: tab,
      examFocusQuestionIds: questionIds,
      examFocusChapterId: chapterId,
    });
  },

  clearExamFocusQuestions: () => set({ examFocusQuestionIds: null }),

  addDevice: (device) => {
    const cleanModel = (device.model ?? "").trim().slice(0, 120);
    if (!cleanModel) return;
    set((s) => ({
      devices: [{ ...device, model: cleanModel, id: `dev-${Date.now()}` }, ...s.devices],
    }));
    get().persist();
  },

  removeDevice: (deviceId) => {
    set((s) => ({
      devices: s.devices.filter((d) => d.id !== deviceId),
    }));
    get().persist();
  },

  importDevicesBulk: (items) => {
    const valid = items
      .map((item) => ({ ...item, model: (item.model ?? "").trim().slice(0, 120) }))
      .filter((item) => item.model.length > 0);
    if (valid.length === 0) return;
    set((s) => ({
      devices: [
        ...valid.map((item, idx) => ({ ...item, id: `dev-bom-${Date.now()}-${idx}` })),
        ...s.devices,
      ],
    }));
    get().persist();
  },

  addChatMessage: (msg) => {
    set((s) => ({
      messages: [
        ...s.messages,
        {
          ...msg,
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    get().persist();
  },

  confirmMessageUnderstanding: (msgId) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === msgId ? { ...m, confirmedUnderstanding: true } : m
      ),
    }));
    const firstNode = get().knowledgeNodes[0];
    if (firstNode) {
      get().rateKnowledgeNode(firstNode.id, "Good", "expert_confirm", "专家对话确认理解点");
    } else {
      get().persist();
    }
  },

  markMessageSavedToGraph: (msgId) => {
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === msgId ? { ...m, savedToGraph: true } : m
      ),
    }));
    get().persist();
  },

  setPrimaryProvider: (providerId) => {
    set((s) => ({
      providers: s.providers.map((p) => ({ ...p, isPrimary: p.id === providerId })),
    }));
    get().persist();
  },

  enableLocalOllama: () => {
    set((s) => ({
      providers: s.providers.map((p) =>
        p.preset === "ollama"
          ? { ...p, hasKey: true, maskedKey: "local-ollama", isPrimary: true }
          : { ...p, isPrimary: false }
      ),
    }));
    get().persist();
  },

  updateProviderConfig: (providerId, patch) => {
    if (patch.name !== undefined && looksLikeApiKey(patch.name)) {
      return { ok: false, error: "名称栏不能填写 API Key，请填到密码框中" };
    }
    if (patch.model !== undefined && looksLikeApiKey(patch.model)) {
      return { ok: false, error: "模型名字段疑似填入 API Key，已拦截" };
    }
    if (patch.baseUrl !== undefined && looksLikeApiKey(patch.baseUrl)) {
      return { ok: false, error: "接口地址字段疑似包含 API Key，已拦截" };
    }
    const cleanPatch: Partial<ProviderConfig> = {
      ...patch,
      ...(patch.lastTestMessage !== undefined
        ? { lastTestMessage: scrubKeyLikeTokens(patch.lastTestMessage) }
        : {}),
    };
    set((s) => ({
      providers: s.providers.map((p) => (p.id === providerId ? { ...p, ...cleanPatch } : p)),
    }));
    get().persist();
    return { ok: true };
  },

  saveProviderSecret: async (providerId, rawKey) => {
    const clean = rawKey.trim();
    await nativeSetProviderKey(providerId, clean);
    set((s) => {
      const currentPrimary = s.providers.find((p) => p.isPrimary);
      const shouldPromote = Boolean(clean) && (!currentPrimary || !currentPrimary.hasKey);
      return {
        providers: s.providers.map((p) =>
          p.id === providerId
            ? {
                ...p,
                hasKey: Boolean(clean),
                maskedKey: clean ? "已保存" : "",
                isPrimary: shouldPromote ? true : p.isPrimary,
              }
            : shouldPromote
            ? { ...p, isPrimary: false }
            : p
        ),
      };
    });
    get().persist();
  },

  clearProviderSecret: async (providerId) => {
    await nativeDeleteProviderKey(providerId);
    set((s) => ({
      providers: s.providers.map((p) =>
        p.id === providerId ? { ...p, hasKey: false, maskedKey: "" } : p
      ),
    }));
    get().persist();
  },

  addCustomProvider: async ({ name, baseUrl, model, apiFormat = "openai", apiKey }) => {
    const rawName = (name ?? "").trim();
    const cleanUrl = baseUrl.trim();
    const cleanModel = model.trim();
    const cleanKey = (apiKey ?? "").trim();

    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      return { ok: false, error: "接口地址必须以 http:// 或 https:// 开头" };
    }
    if (looksLikeApiKey(cleanUrl)) {
      return { ok: false, error: "接口地址疑似包含 API Key，请勿将密钥拼接到 URL 中" };
    }
    if (!cleanModel) {
      return { ok: false, error: "请填写默认模型名，模型名不能为空" };
    }
    if (looksLikeApiKey(cleanModel)) {
      return { ok: false, error: "模型名栏疑似填入 API Key，请将密钥填写到密码框中" };
    }
    if (looksLikeApiKey(rawName)) {
      return {
        ok: false,
        error: "检测到名称栏疑似填入 API Key，已阻止明文展示。请将密钥填到下方「API Key」密码框，名称可留空自动生成。",
      };
    }

    const existingProviders = get().providers;
    const customCount = existingProviders.filter((p) => p.preset === "custom").length;
    const safeName = buildSafeProviderName(rawName, cleanUrl, customCount);
    const id = `prov-custom-${Date.now()}`;

    if (cleanKey) {
      await nativeSetProviderKey(id, cleanKey);
    }

    const currentPrimary = existingProviders.find((p) => p.isPrimary);
    const shouldPromoteToPrimary = Boolean(cleanKey) && (!currentPrimary || !currentPrimary.hasKey);

    const prov: ProviderConfig = {
      id,
      name: safeName,
      preset: "custom",
      apiFormat,
      baseUrl: cleanUrl,
      model: cleanModel,
      availableModels: [cleanModel],
      isPrimary: shouldPromoteToPrimary,
      hasKey: Boolean(cleanKey),
      maskedKey: cleanKey ? "已保存" : "",
      monthlyTokens: 0,
      estimatedCostCny: 0,
      lastTestStatus: "idle",
    };
    set((s) => ({
      providers: [
        ...(shouldPromoteToPrimary
          ? s.providers.map((p) => ({ ...p, isPrimary: false }))
          : s.providers),
        prov,
      ],
    }));
    get().persist();
    return { ok: true, providerId: id, promotedToPrimary: shouldPromoteToPrimary };
  },

  removeCustomProvider: async (providerId) => {
    await nativeDeleteProviderKey(providerId);
    set((s) => {
      const next = s.providers.filter((p) => p.id !== providerId);
      if (next.length > 0 && !next.some((p) => p.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return { providers: next };
    });
    get().persist();
  },

  setExpertModelOverride: (role, providerId) => {
    set((s) => {
      const next = { ...s.expertModelOverrides };
      if (!providerId) delete next[role];
      else next[role] = providerId;
      return { expertModelOverrides: next };
    });
    get().persist();
  },

  recordTokenUsage: (providerId, model, tokens) => {
    if (tokens <= 0) return;
    const costCny = Number(((tokens / 1_000_000) * 2.0).toFixed(4));
    const entry: UsageLog = {
      id: `u-${Date.now()}`,
      providerId,
      model,
      promptTokens: Math.round(tokens * 0.65),
      completionTokens: Math.round(tokens * 0.35),
      costCny,
      timestamp: nowTimestamp(),
    };
    set((s) => ({
      providers: s.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              monthlyTokens: p.monthlyTokens + tokens,
              estimatedCostCny: Number((p.estimatedCostCny + costCny).toFixed(3)),
            }
          : p
      ),
      usageLogs: [entry, ...s.usageLogs].slice(0, 200),
    }));
    get().persist();
  },

  clearAllUserData: () => {
    const existingProviders = get().providers;
    existingProviders.forEach((p) => {
      if (p.hasKey) {
        void nativeDeleteProviderKey(p.id);
      }
    });
    void nativeClearAppState();
    set({
      ...createCleanFactorySlice(),
      serialLogBuffer: "",
      lastJudgeEvidence: null,
      activeEditorFile: "",
      activeEditorSnippet: "",
      recentBuildOutput: "",
    });
  },

  hydrate: async () => {
    try {
      const raw = await nativeLoadAppState();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedSlice>;
        const prevSchema =
          typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 0;
        const needsMigration = prevSchema < APP_SCHEMA_VERSION;

        // 防止旧版本预置示例项目（isSample / proj-cart / proj-demo）在升级后复活
        const LEGACY_DEMO_PROJ_RE = /^(?:proj-cart|proj-demo|sample-|demo-)/i;
        const rawProjects = Array.isArray(parsed.projects) ? parsed.projects : [];
        const cleanProjects = needsMigration
          ? rawProjects.filter(
              (p) => p && !p.isSample && !LEGACY_DEMO_PROJ_RE.test(String(p.id ?? ""))
            )
          : rawProjects;
        const droppedProjectIds = new Set(
          rawProjects
            .filter((p) => !cleanProjects.some((cp) => cp.id === p?.id))
            .map((p) => p?.id)
        );

        const cleanMilestones = (Array.isArray(parsed.milestones) ? parsed.milestones : []).filter(
          (m) => !droppedProjectIds.has(m.projectId)
        );
        const cleanTasks = (Array.isArray(parsed.tasks) ? parsed.tasks : []).filter(
          (t) => !droppedProjectIds.has(t.projectId)
        );
        const cleanBugs = (Array.isArray(parsed.bugs) ? parsed.bugs : []).filter(
          (b) => !droppedProjectIds.has(b.projectId)
        );
        const cleanNodes = (
          Array.isArray(parsed.knowledgeNodes) ? parsed.knowledgeNodes : []
        ).map((n) => ({
          ...n,
          fsrs: sanitizeFsrsCardState(n.fsrs),
        }));

        const cleanActiveId = cleanProjects.some((p) => p.id === parsed.activeProjectId)
          ? (parsed.activeProjectId ?? "")
          : (cleanProjects[0]?.id ?? "");

        const rawHw = parsed.hardwareStatus ?? INITIAL_HARDWARE_STATUS;
        const cleanHw: HardwareStatus =
          needsMigration && !rawHw.serialConnected && rawHw.serialPort === "COM3" && cleanProjects.length === 0
            ? { ...rawHw, serialPort: "" }
            : rawHw;

        const cleanKbSyncAt =
          needsMigration && parsed.kbLastSyncAt === "2026-12-25 09:30:00"
            ? ""
            : (parsed.kbLastSyncAt ?? "");

        // 防历史脏数据泄漏 API Key 到名称/模型/URL/报错/脱敏字段，脱敏统一只显示「已保存」
        let cleanProviders = Array.isArray(parsed.providers)
          ? parsed.providers.map((p, idx) => sanitizeProviderForStorage(p, idx))
          : INITIAL_PROVIDERS;

        // 桌面端启动时仅向后端查询布尔 has_provider_key 对齐真实密钥状态
        if (isTauriRuntime()) {
          cleanProviders = await Promise.all(
            cleanProviders.map(async (p) => {
              if (p.preset === "ollama") return p;
              try {
                const exists = await nativeHasProviderKey(p.id);
                return {
                  ...p,
                  hasKey: exists,
                  maskedKey: exists ? "已保存" : "",
                };
              } catch {
                return p;
              }
            })
          );
        }

        const cleanDraftFiles =
          parsed.draftFiles && typeof parsed.draftFiles === "object"
            ? (parsed.draftFiles as Record<string, string>)
            : {};

        set((s) => ({
          ...s,
          ...parsed,
          schemaVersion: APP_SCHEMA_VERSION,
          draftFiles: cleanDraftFiles,
          customPlanItems: Array.isArray(parsed.customPlanItems) ? parsed.customPlanItems : [],
          planItemOverrides:
            parsed.planItemOverrides && typeof parsed.planItemOverrides === "object"
              ? parsed.planItemOverrides
              : {},
          providers: cleanProviders,
          projects: cleanProjects,
          activeProjectId: cleanActiveId,
          milestones: cleanMilestones,
          tasks: cleanTasks,
          bugs: cleanBugs,
          knowledgeNodes: cleanNodes,
          hardwareStatus: cleanHw,
          kbLastSyncAt: cleanKbSyncAt,
          kbVersion: APP_KB_VERSION,
          customQuestions: Array.isArray(parsed.customQuestions) ? parsed.customQuestions : [],
          examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts : [],
          wrongQuestions: Array.isArray(parsed.wrongQuestions) ? parsed.wrongQuestions : [],
          mockExamSessions: Array.isArray(parsed.mockExamSessions) ? parsed.mockExamSessions : [],
          showSplash: parsed.splashEnabled ?? s.splashEnabled,
          hydrated: true,
        }));

        if (needsMigration) {
          get().recalculateCapability();
          get().regenerateDailyPlan();
          get().persist();
        }
        return;
      }
    } catch {
      // Fallback to clean factory state
    }
    set({ hydrated: true });
  },

  persist: () => {
    const slice = pickPersisted(get());
    void nativeSaveAppState(JSON.stringify(slice));
  },
}));
