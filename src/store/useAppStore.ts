import { create } from "zustand";
import {
  BASELINE_ASSESSMENT_DRILLS,
  INITIAL_HARDWARE_STATUS,
  INITIAL_KNOWLEDGE_DOCS,
  INITIAL_PROVIDERS,
} from "@/data/seedData";
import {
  createInitialFsrsState,
  retrievabilityToMastery,
  reviewKnowledgeCard,
} from "@/lib/fsrsEngine";
import {
  buildDynamicDailyPlan,
  buildInitialDataForProject,
  computeDimensionsFromNodes,
} from "@/lib/projectFactory";
import {
  maskSecret,
  nativeDeleteProviderKey,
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
  DeviceItem,
  DrillExercise,
  ExpertRole,
  FaultEvidence,
  FsrsRatingLabel,
  HardwareStatus,
  KnowledgeDoc,
  KnowledgeNode,
  Milestone,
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
} from "@/types/models";

interface PersistedSlice {
  theme: ThemeMode;
  splashEnabled: boolean;
  projects: Project[];
  activeProjectId: string;
  milestones: Milestone[];
  tasks: ProjectTask[];
  bugs: BugRecord[];
  knowledgeNodes: KnowledgeNode[];
  reviewLogs: ReviewLogEntry[];
  planMaxMinutes: number;
  capabilitySnapshots: CapabilitySnapshot[];
  dailyPlan: DailyPlan;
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
    options?: { initialDevices?: Array<Omit<DeviceItem, "id">> }
  ) => void;
  deleteProject: (projectId: string) => void;
  adoptRecommendedProject: (rec: RecommendedProject) => void;
  setProjectStep: (projectId: string, step: WorkflowStepId) => void;
  toggleTaskStatus: (taskId: string) => void;
  addTask: (task: Omit<ProjectTask, "id">) => void;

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
  setPlanMaxMinutes: (minutes: number) => void;
  regenerateDailyPlan: () => void;
  submitDrillAnswer: (drillId: string, answer: string, elapsedSec?: number) => boolean;
  completeBaselineAssessment: (results: Record<string, boolean>) => void;
  recalculateCapability: () => void;

  // Knowledge Base
  addPersonalDoc: (doc: Omit<KnowledgeDoc, "id" | "version">) => void;
  syncPublicKnowledge: () => void;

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
  updateProviderConfig: (providerId: string, patch: Partial<ProviderConfig>) => void;
  saveProviderSecret: (providerId: string, rawKey: string) => Promise<void>;
  clearProviderSecret: (providerId: string) => Promise<void>;
  addCustomProvider: (name: string, baseUrl: string, model: string) => void;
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

function pickPersisted(s: AppState): PersistedSlice {
  return {
    theme: s.theme,
    splashEnabled: s.splashEnabled,
    projects: s.projects,
    activeProjectId: s.activeProjectId,
    milestones: s.milestones,
    tasks: s.tasks,
    bugs: s.bugs,
    knowledgeNodes: s.knowledgeNodes,
    reviewLogs: s.reviewLogs,
    planMaxMinutes: s.planMaxMinutes,
    capabilitySnapshots: s.capabilitySnapshots,
    dailyPlan: s.dailyPlan,
    devices: s.devices,
    knowledgeDocs: s.knowledgeDocs,
    drills: s.drills,
    messages: s.messages,
    providers: s.providers,
    expertModelOverrides: s.expertModelOverrides,
    hardwareStatus: s.hardwareStatus,
    auditLogs: s.auditLogs,
    usageLogs: s.usageLogs,
    kbLastSyncAt: s.kbLastSyncAt,
    kbVersion: s.kbVersion,
  };
}

function createCleanFactorySlice(): PersistedSlice {
  return {
    theme: "light",
    splashEnabled: true,
    projects: [],
    activeProjectId: "",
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
    devices: [],
    knowledgeDocs: INITIAL_KNOWLEDGE_DOCS,
    drills: BASELINE_ASSESSMENT_DRILLS,
    messages: [],
    providers: INITIAL_PROVIDERS,
    expertModelOverrides: {},
    hardwareStatus: INITIAL_HARDWARE_STATUS,
    auditLogs: [],
    usageLogs: [],
    kbLastSyncAt: "2026-12-25 09:30:00",
    kbVersion: "2026.12.1",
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
    const init = buildInitialDataForProject(cleanProject);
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
        nextNodes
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
        s.knowledgeNodes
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

  adoptRecommendedProject: (rec) => {
    const id = `proj-${Date.now()}`;
    const now = new Date().toISOString();
    const isEsp = rec.title.toLowerCase().includes("esp32");
    const isRos = rec.title.toLowerCase().includes("ros");
    const project: Project = {
      id,
      name: rec.title,
      goal: rec.goal,
      path: `D:\\HardwareProjects\\${id}`,
      projectType: isEsp ? "platformio" : isRos ? "ros2" : "cmake",
      profile: {
        chip: isEsp ? "ESP32-S3" : isRos ? "Linux / ROS 2" : "STM32",
        buildCmd: isEsp ? "pio run" : isRos ? "colcon build" : "cmake --build build",
        flashCmd: isEsp ? "pio run -t upload" : isRos ? "ros2 launch bringup.launch.py" : "openocd ...",
        serialPort: "COM3",
        baudRate: 115200,
        peripherals: rec.skillsTrained,
        structureSummary: `由器件仓「${rec.tier}」推荐一键生成，预计周期 ${rec.estimatedDays} 天。`,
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

  toggleTaskStatus: (taskId) => {
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId ? { ...t, status: t.status === "done" ? "in_progress" : "done" } : t
      ),
    }));
    get().recalculateCapability();
    get().regenerateDailyPlan();
    get().persist();
  },

  addTask: (task) => {
    set((s) => ({
      tasks: [...s.tasks, { ...task, id: `task-${Date.now()}` }],
    }));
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
    const nextCompleted = target ? !target.completed : false;
    set((s) => ({
      dailyPlan: {
        ...s.dailyPlan,
        items: s.dailyPlan.items.map((i) =>
          i.id === itemId ? { ...i, completed: nextCompleted } : i
        ),
      },
    }));
    if (target?.linkedNodeId && nextCompleted) {
      get().rateKnowledgeNode(target.linkedNodeId, "Good", "manual", `完成每日计划：${target.title}`);
    } else {
      get().persist();
    }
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
      s.planMaxMinutes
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

  syncPublicKnowledge: () => {
    set({
      kbLastSyncAt: nowTimestamp(),
      kbVersion: "2026.12.2",
    });
    get().persist();
  },

  addDevice: (device) => {
    set((s) => ({
      devices: [{ ...device, id: `dev-${Date.now()}` }, ...s.devices],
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
    set((s) => ({
      devices: [
        ...items.map((item, idx) => ({ ...item, id: `dev-bom-${Date.now()}-${idx}` })),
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
    set((s) => ({
      providers: s.providers.map((p) => (p.id === providerId ? { ...p, ...patch } : p)),
    }));
    get().persist();
  },

  saveProviderSecret: async (providerId, rawKey) => {
    const clean = rawKey.trim();
    await nativeSetProviderKey(providerId, clean);
    set((s) => ({
      providers: s.providers.map((p) =>
        p.id === providerId
          ? { ...p, hasKey: Boolean(clean), maskedKey: maskSecret(clean) }
          : p
      ),
    }));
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

  addCustomProvider: (name, baseUrl, model) => {
    const prov: ProviderConfig = {
      id: `prov-custom-${Date.now()}`,
      name,
      preset: "custom",
      apiFormat: "openai",
      baseUrl,
      model,
      availableModels: [model],
      isPrimary: false,
      hasKey: false,
      maskedKey: "",
      monthlyTokens: 0,
      estimatedCostCny: 0,
      lastTestStatus: "idle",
    };
    set((s) => ({ providers: [...s.providers, prov] }));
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
    set({
      ...createCleanFactorySlice(),
      serialLogBuffer: "",
      lastJudgeEvidence: null,
      activeEditorFile: "",
      activeEditorSnippet: "",
      recentBuildOutput: "",
    });
    get().persist();
  },

  hydrate: async () => {
    try {
      const raw = await nativeLoadAppState();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedSlice>;
        set((s) => ({
          ...s,
          ...parsed,
          showSplash: parsed.splashEnabled ?? s.splashEnabled,
          hydrated: true,
        }));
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
