/**
 * 根据用户真实项目动态生成初始里程碑、任务、知识点（挂真实 ts-fsrs 卡）与每日计划
 * 严格禁止预置任何个人项目数据冒充用户数据
 */
import { generateProjectCodeDrills } from "@/lib/drillGenerator";
import {
  createInitialFsrsState,
  formatDueShort,
  getCardRetrievabilityPct,
  isCardDue,
} from "@/lib/fsrsEngine";
import { isHighConfidenceBlindSpot } from "@/lib/recommender";
import type {
  CapabilityDimension,
  DailyPlan,
  DailyPlanItem,
  DrillExercise,
  ExamAttemptRecord,
  ExamQuestion,
  KnowledgeNode,
  Milestone,
  Project,
  ProjectTask,
  WrongQuestionRecord,
} from "@/types/models";

export interface DailyPlanItemOverride {
  title?: string;
  estimatedMinutes?: number;
  pinned?: boolean;
  deleted?: boolean;
  completed?: boolean;
}

export function buildInitialDataForProject(
  project: Project,
  options?: { skipTemplate?: boolean }
): {
  milestones: Milestone[];
  tasks: ProjectTask[];
  knowledgeNodes: KnowledgeNode[];
  drills: DrillExercise[];
} {
  if (options?.skipTemplate) {
    return {
      milestones: [],
      tasks: [],
      knowledgeNodes: [],
      drills: [],
    };
  }

  const pid = project.id;
  const chipLower = `${project.name} ${project.profile.chip} ${project.projectType}`.toLowerCase();
  const isEsp32 = chipLower.includes("esp32") || project.projectType === "esp-idf";
  const isRos = chipLower.includes("ros") || chipLower.includes("linux") || project.projectType === "ros2";

  const ms1Id = `ms-${pid}-1`;
  const ms2Id = `ms-${pid}-2`;
  const ms3Id = `ms-${pid}-3`;

  const milestones: Milestone[] = [
    {
      id: ms1Id,
      projectId: pid,
      title: `M1 ${project.profile.chip.split(" ")[0]} 工程编译与串口基线验证`,
      status: "in_progress",
      order: 1,
      isTemplate: true,
    },
    {
      id: ms2Id,
      projectId: pid,
      title: isEsp32
        ? "M2 外设驱动、Wi-Fi/通信与看门狗联调"
        : isRos
        ? "M2 节点通信、驱动接入与话题同步"
        : "M2 核心外设驱动与协议闭环联调",
      status: "todo",
      order: 2,
      isTemplate: true,
    },
    {
      id: ms3Id,
      projectId: pid,
      title: "M3 稳定性压测、故障复盘与结项验收",
      status: "todo",
      order: 3,
      isTemplate: true,
    },
  ];

  const tasks: ProjectTask[] = [
    {
      id: `task-${pid}-1`,
      projectId: pid,
      milestoneId: ms1Id,
      title: `验证「${project.name}」本地编译与串口输出基线`,
      acceptanceCriteria: "编译 0 error，串口打印启动日志并命中 [BOOT_OK]",
      source: "decompose",
      status: "in_progress",
      isTemplate: true,
    },
    {
      id: `task-${pid}-2`,
      projectId: pid,
      milestoneId: ms2Id,
      title: isEsp32
        ? "打通 ESP32 主外设与网络/串口状态上报"
        : isRos
        ? "验证主节点话题发布频率与时间戳一致性"
        : "实现核心外设初始化并完成首轮串口日志判卷",
      acceptanceCriteria: "连续运行 60 秒无崩溃签名且输出 [VERIFY_PASS]",
      source: "decompose",
      status: "todo",
      isTemplate: true,
    },
    {
      id: `task-${pid}-3`,
      projectId: pid,
      milestoneId: ms3Id,
      title: "完成稳定性压测、错题/Bug 复盘与结项交付验证",
      acceptanceCriteria: "无未关闭高危 Bug，连续回归判卷通过",
      source: "decompose",
      status: "todo",
      isTemplate: true,
    },
  ];

  const kn1Id = `kn-${pid}-1`;
  const kn2Id = `kn-${pid}-2`;
  const kn3Id = `kn-${pid}-3`;

  const knowledgeNodes: KnowledgeNode[] = isEsp32
    ? [
        {
          id: kn1Id,
          name: "ESP32 启动流程与分区表布局",
          category: "固件开发",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "ESP-IDF Guide · Partition Tables & Bootloader",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn2Id,
          name: "ESP32 Guru Meditation 崩溃回溯",
          category: "调试方法",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "ESP-IDF Guide · Fatal Errors & Backtrace",
          prerequisites: [kn1Id],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn3Id,
          name: "UART / I2C / Wi-Fi 通信稳定性",
          category: "通信协议",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "ESP32-S3 TRM · Peripheral Interfaces",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
      ]
    : isRos
    ? [
        {
          id: kn1Id,
          name: "Linux 串口与设备权限 (udev)",
          category: "Linux系统",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "Linux Kernel Docs · serial/tty",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn2Id,
          name: "ROS 2 节点通信与 TF2 同步",
          category: "ROS/导航",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "ROS 2 Humble Docs · tf2",
          prerequisites: [kn1Id],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn3Id,
          name: "日志排查与异常复现",
          category: "调试方法",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "ROS 2 Logging & Diagnostics",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
      ]
    : [
        {
          id: kn1Id,
          name: `${project.profile.chip.split(" ")[0]} DMA 与外设初始化`,
          category: "固件开发",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "芯片参考手册 · 时钟树与外设初始化",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn2Id,
          name: "串口/总线通信协议调试",
          category: "通信协议",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "UART / I2C / SPI 协议速查",
          prerequisites: [],
          fsrs: createInitialFsrsState(),
        },
        {
          id: kn3Id,
          name: "硬件异常定位与日志判卷",
          category: "调试方法",
          masteryLevel: "unpracticed",
          masteryScore: 50,
          selfConfidence: 3,
          bugCount: 0,
          manualChapter: "嵌入式可靠性调试手册",
          prerequisites: [kn1Id],
          fsrs: createInitialFsrsState(),
        },
      ];

  // 从用户真实工程源码与档案自动生成四类机器判卷攻坚题（预测串口输出 / 代码找茬 / 参数计算 / 波形时序）
  const drills: DrillExercise[] = generateProjectCodeDrills(project, knowledgeNodes);

  return { milestones, tasks, knowledgeNodes, drills };
}

/**
 * 根据各里程碑下属任务的完成情况自动推进里程碑状态：
 * - 有任务的里程碑：全部任务 done -> done；部分完成或有 in_progress -> in_progress；全部 todo -> 若前一里程碑已 done 则自动推进为 in_progress，否则 todo
 * - 无任务的里程碑：保留已有状态（若前一里程碑已 done 且自身为 todo，自动推进为 in_progress）
 */
export function syncMilestonesFromTasks(
  milestones: Milestone[],
  tasks: ProjectTask[],
  projectId: string
): Milestone[] {
  const projMs = milestones
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.order - b.order);
  if (projMs.length === 0) return milestones;

  const statusById = new Map<string, Milestone["status"]>();
  let prevDone = false;

  for (const ms of projMs) {
    const linked = tasks.filter((t) => t.projectId === projectId && t.milestoneId === ms.id);
    let nextStatus: Milestone["status"];
    if (linked.length > 0) {
      const doneCount = linked.filter((t) => t.status === "done").length;
      const activeCount = linked.filter((t) => t.status === "in_progress").length;
      if (doneCount === linked.length) {
        nextStatus = "done";
      } else if (doneCount > 0 || activeCount > 0 || prevDone) {
        nextStatus = "in_progress";
      } else {
        nextStatus = "todo";
      }
    } else {
      nextStatus = ms.status === "todo" && prevDone ? "in_progress" : ms.status;
    }
    statusById.set(ms.id, nextStatus);
    prevDone = nextStatus === "done";
  }

  return milestones.map((m) =>
    statusById.has(m.id) ? { ...m, status: statusById.get(m.id)! } : m
  );
}

/**
 * 能力画像维度分 = 该维度已实测（reps > 0）FSRS 知识卡的平均保持率（0-100）；
 * 仅有未测评新卡（reps === 0）或无卡片的维度返回 null（显示「未测评」，严禁写死 50 分假基线）
 */
export function computeDimensionsFromNodes(
  nodes: KnowledgeNode[],
  prevDims?: CapabilityDimension[],
  now = new Date()
): CapabilityDimension[] {
  const dims: CapabilityDimension["dimension"][] = [
    "电路基础",
    "固件开发",
    "通信协议",
    "Linux系统",
    "ROS/导航",
    "调试方法",
  ];
  return dims.map((dim) => {
    const matched = nodes.filter((n) => n.category === dim && n.fsrs && n.fsrs.reps > 0);
    if (matched.length === 0) {
      return { dimension: dim, score: null, delta: 0, cardCount: 0 };
    }
    const avgR = Math.round(
      matched.reduce((acc, n) => acc + getCardRetrievabilityPct(n.fsrs, now), 0) /
        matched.length
    );
    const prev = prevDims?.find((d) => d.dimension === dim);
    return {
      dimension: dim,
      score: avgR,
      delta: prev && prev.score !== null ? avgR - prev.score : 0,
      cardCount: matched.length,
    };
  });
}

/**
 * 今日计划 = 高置信盲区 + 刷题 FSRS 到期复习题 + 其他 FSRS 到期复习 + 薄弱知识点新题 + 里程碑任务
 * 严格遵守计划总时长上限（默认 60 分钟），超限按优先级截断
 */
export function buildDynamicDailyPlan(
  projects: Project[],
  activeProjectId: string,
  tasks: ProjectTask[],
  nodes: KnowledgeNode[],
  maxMinutes = 60,
  now = new Date(),
  examContext?: {
    allQuestions: ExamQuestion[];
    attempts: ExamAttemptRecord[];
    wrongQuestions: WrongQuestionRecord[];
  },
  customState?: {
    customItems?: DailyPlanItem[];
    overrides?: Record<string, DailyPlanItemOverride>;
  }
): DailyPlan {
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const today = now.toISOString().slice(0, 10);
  const allQuestions = examContext?.allQuestions ?? [];
  const attempts = examContext?.attempts ?? [];
  const wrongQuestions = examContext?.wrongQuestions ?? [];
  const attemptedIds = new Set(attempts.map((a) => a.questionId));
  const customItems = (customState?.customItems ?? []).map((item) => ({
    ...item,
    isCustom: true,
    type: "custom" as const,
  }));
  const overrides = customState?.overrides ?? {};

  const candidates: DailyPlanItem[] = [];
  const usedNodeIds = new Set<string>();

  // 优先级 1：高置信盲区（含刷题高置信答错置顶与图谱盲区）
  const blindSpots = [...nodes]
    .filter(isHighConfidenceBlindSpot)
    .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));
  for (const n of blindSpots) {
    const r = getCardRetrievabilityPct(n.fsrs, now);
    usedNodeIds.add(n.id);
    const matchedQs = allQuestions.filter((q) => q.knowledgeNodeId === n.id);
    const wrongForNode = wrongQuestions.filter(
      (w) => w.status === "open" && w.knowledgeNodeId === n.id
    );
    const linkedQIds = [
      ...wrongForNode.map((w) => w.questionId),
      ...matchedQs.map((q) => q.id),
    ].slice(0, 5);
    candidates.push({
      id: `dp-blind-${n.id}`,
      title:
        linkedQIds.length > 0
          ? `高置信盲区复盘：「${n.name}」（${Math.min(3, linkedQIds.length)} 题）`
          : `盲区修补：复盘「${n.name}」并完成 1 次验证`,
      type: "reinforce",
      completed: false,
      estimatedMinutes: 15,
      retrievability: r,
      reason: `${n.name} · 高置信盲区（自评 ${n.selfConfidence}/5 · 保持率 ${r}%，${formatDueShort(n.fsrs.dueDate, now)}）`,
      linkedNodeId: n.id,
      linkedQuestionIds: linkedQIds.length > 0 ? linkedQIds : undefined,
      knowledgeTag: n.name,
    });
  }

  // 优先级 2：FSRS 到期复习（优先生成带题单的到期复习题 `exam_due`，其次普通 `fsrs_due`）
  const dueNodes = [...nodes]
    .filter((n) => !usedNodeIds.has(n.id) && n.fsrs && n.fsrs.reps > 0 && isCardDue(n.fsrs, now))
    .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));
  for (const n of dueNodes) {
    const r = getCardRetrievabilityPct(n.fsrs, now);
    const dueLabel = formatDueShort(n.fsrs.dueDate, now);
    usedNodeIds.add(n.id);
    const matchedQs = allQuestions.filter((q) => q.knowledgeNodeId === n.id);
    if (matchedQs.length > 0) {
      const wrongFirst = [
        ...wrongQuestions
          .filter((w) => w.status === "open" && w.knowledgeNodeId === n.id)
          .map((w) => w.questionId),
        ...matchedQs.map((q) => q.id),
      ];
      const uniqueIds = Array.from(new Set(wrongFirst)).slice(0, 4);
      candidates.push({
        id: `dp-exam-due-${n.id}`,
        title: `到期复习题：「${n.name}」（${uniqueIds.length} 题）`,
        type: "exam_due",
        completed: false,
        estimatedMinutes: 10,
        retrievability: r,
        reason: `${n.name} · 保持率 ${r}%，${dueLabel}`,
        linkedNodeId: n.id,
        linkedQuestionIds: uniqueIds,
        knowledgeTag: n.name,
      });
    } else {
      candidates.push({
        id: `dp-fsrs-${n.id}`,
        title: `FSRS 到期复习：「${n.name}」`,
        type: "fsrs_due",
        completed: false,
        estimatedMinutes: 15,
        retrievability: r,
        reason: `${n.name} · 保持率 ${r}%，${dueLabel}（稳定度 ${n.fsrs.stability}d）`,
        linkedNodeId: n.id,
        knowledgeTag: n.name,
      });
    }
  }

  // 优先级 3：薄弱知识点新题（刷题/学习产生薄弱节点，或已开始刷题后持续推薄弱新题）
  if (allQuestions.length > 0 && (nodes.length > 0 || attempts.length > 0)) {
    const weakNodes = [...nodes]
      .filter((n) => !usedNodeIds.has(n.id))
      .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));

    let weakAdded = 0;
    for (const n of weakNodes) {
      if (weakAdded >= 2) break;
      const freshQs = allQuestions.filter(
        (q) => q.knowledgeNodeId === n.id && !attemptedIds.has(q.id)
      );
      if (freshQs.length === 0) continue;
      const r = getCardRetrievabilityPct(n.fsrs, now);
      const batch = freshQs.slice(0, 3);
      candidates.push({
        id: `dp-exam-weak-${n.id}`,
        title: `薄弱知识点新题：「${n.name}」（${batch.length} 题）`,
        type: "exam_weak",
        completed: false,
        estimatedMinutes: 10,
        retrievability: r,
        reason: `${n.name} · 保持率 ${r}%，薄弱知识点新题巩固`,
        linkedNodeId: n.id,
        linkedQuestionIds: batch.map((q) => q.id),
        knowledgeTag: n.name,
      });
      weakAdded++;
    }

    // 若用户已导入自定义题库且尚未刷完，加入薄弱/新导入题库调度
    const importedFresh = allQuestions.filter(
      (q) => q.source !== "builtin" && !attemptedIds.has(q.id)
    );
    if (importedFresh.length > 0) {
      const sample = importedFresh.slice(0, 4);
      candidates.push({
        id: `dp-exam-imported`,
        title: `导入题库新题练习（${sample.length} 题）`,
        type: "exam_weak",
        completed: false,
        estimatedMinutes: 10,
        reason: `${sample[0].sourceLabel ?? "自定义题库"} · 新导入待调度题目`,
        linkedQuestionIds: sample.map((q) => q.id),
        knowledgeTag: sample[0].knowledgeTag,
      });
    }
  }

  // 优先级 4：当前项目的里程碑任务（未完成任务，以及已完成且存在未删除 override 的任务，完成态以 ProjectTask.status 为唯一真相源）
  if (activeProject) {
    const projectTasks = tasks.filter((t) => {
      if (t.projectId !== activeProject.id) return false;
      if (t.status !== "done") return true;
      const ov = overrides[`dp-task-${t.id}`];
      return Boolean(ov && !ov.deleted);
    });
    for (const t of projectTasks) {
      candidates.push({
        id: `dp-task-${t.id}`,
        title: t.title,
        type: "project",
        completed: t.status === "done",
        estimatedMinutes: 20,
        reason: `${t.isTemplate ? "模板建议 · " : ""}里程碑任务 · 项目「${activeProject.name}」`,
        linkedProjectId: activeProject.id,
        isTemplate: t.isTemplate,
      });
    }
  }

  // 应用用户对自动条目的编辑、置顶、完成态与删除屏蔽（dp-task-* 完成态以 ProjectTask.status 为唯一真相源）
  const visibleAuto: DailyPlanItem[] = [];
  for (const item of candidates) {
    const ov = overrides[item.id];
    if (ov?.deleted) continue;
    const isProjectTaskItem = item.id.startsWith("dp-task-");
    visibleAuto.push({
      ...item,
      title: ov?.title !== undefined ? ov.title : item.title,
      estimatedMinutes:
        ov?.estimatedMinutes !== undefined ? ov.estimatedMinutes : item.estimatedMinutes,
      pinned: ov?.pinned ?? item.pinned ?? false,
      completed: isProjectTaskItem ? item.completed : (ov?.completed ?? item.completed),
    });
  }

  // 手动条目与置顶自动条目绝不被重算冲掉；剩余自动条目按总时长上限填充
  const pinnedCustom = customItems.filter((i) => i.pinned);
  const unpinnedCustom = customItems.filter((i) => !i.pinned);
  const pinnedAuto = visibleAuto.filter((i) => i.pinned);
  const normalAuto = visibleAuto.filter((i) => !i.pinned);

  const selected: DailyPlanItem[] = [...pinnedCustom, ...pinnedAuto, ...unpinnedCustom];
  let totalMinutes = selected.reduce((sum, i) => sum + i.estimatedMinutes, 0);

  for (const item of normalAuto) {
    if (selected.length > 0 && totalMinutes + item.estimatedMinutes > maxMinutes) {
      continue;
    }
    selected.push(item);
    totalMinutes += item.estimatedMinutes;
  }

  return {
    id: `plan-${today}`,
    date: today,
    maxMinutes,
    totalMinutes,
    items: selected,
  };
}

/**
 * 推演次日计划（明日结束时刻的 FSRS 到期复习题预览，用于直观查看明日复习安排）
 */
export function buildTomorrowPlanPreview(
  projects: Project[],
  activeProjectId: string,
  tasks: ProjectTask[],
  nodes: KnowledgeNode[],
  maxMinutes: number,
  examContext: {
    allQuestions: ExamQuestion[];
    attempts: ExamAttemptRecord[];
    wrongQuestions: WrongQuestionRecord[];
  },
  now = new Date()
): DailyPlan {
  const tomorrowEnd = new Date(now.getTime() + 28 * 3600 * 1000);
  return buildDynamicDailyPlan(
    projects,
    activeProjectId,
    tasks,
    nodes,
    maxMinutes,
    tomorrowEnd,
    examContext
  );
}
