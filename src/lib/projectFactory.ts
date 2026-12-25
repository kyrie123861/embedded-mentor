/**
 * 根据用户真实项目动态生成初始里程碑、任务、知识点（挂真实 ts-fsrs 卡）与每日计划
 * 严格禁止预置任何个人项目数据冒充用户数据
 */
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
  KnowledgeNode,
  Milestone,
  Project,
  ProjectTask,
} from "@/types/models";

export function buildInitialDataForProject(project: Project): {
  milestones: Milestone[];
  tasks: ProjectTask[];
  knowledgeNodes: KnowledgeNode[];
  drills: DrillExercise[];
} {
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
    },
    {
      id: ms3Id,
      projectId: pid,
      title: "M3 稳定性压测、故障复盘与结项验收",
      status: "todo",
      order: 3,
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

  const drills: DrillExercise[] = isEsp32
    ? [
        {
          id: `drill-${pid}-1`,
          knowledgeNodeId: kn2Id,
          knowledgeNodeName: knowledgeNodes[1].name,
          type: "manual-qa",
          prompt:
            "ESP32 串口打印 Guru Meditation Error: Core 0 panic'ed (LoadProhibited) 且 EXCVADDR=0x00000004，最可能是什么代码错误？如何定位到源码行？",
          contextSnippet:
            "Guru Meditation Error: Core  0 panic'ed (LoadProhibited).\nEXCVADDR: 0x00000004\nBacktrace: 0x400d1a2c:0x3ffb1f80",
          expectedPattern: "(空指针|NULL|0x04).*(addr2line|idf|Backtrace|解码|ELF)",
          hint: "EXCVADDR 接近 0 通常为空指针成员访问；可用 addr2line 或 idf.py monitor 自动解码 Backtrace。",
          manualRef: "ESP-IDF Guide · Fatal Errors",
          status: "pending",
        },
      ]
    : [
        {
          id: `drill-${pid}-1`,
          knowledgeNodeId: kn3Id,
          knowledgeNodeName: knowledgeNodes[2].name,
          type: "manual-qa",
          prompt: `针对「${project.name}」，在首次编译烧录后串口无任何输出，写出你按顺序排查的 2 个关键检查项。`,
          contextSnippet: `Target: ${project.profile.chip}\nPort: ${project.profile.serialPort} @ ${project.profile.baudRate}`,
          expectedPattern: "(波特率|TX|RX|接线|供电|共地|复位|串口)",
          hint: "优先核对硬件供电/共地、TX/RX 交叉接线以及串口波特率设置。",
          manualRef: "嵌入式调试方法论 · 分层定位法",
          status: "pending",
        },
      ];

  return { milestones, tasks, knowledgeNodes, drills };
}

/**
 * 能力画像维度分 = 该维度所有 FSRS 知识卡的平均保持率（0-100）；无卡片维度返回 null（未测评）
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
    const matched = nodes.filter((n) => n.category === dim);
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
 * 今日计划 = 高置信盲区 + FSRS 到期复习（dueDate <= 今天，按保持率升序）+ 里程碑任务
 * 严格遵守计划总时长上限（默认 60 分钟），超限按优先级截断
 */
export function buildDynamicDailyPlan(
  projects: Project[],
  activeProjectId: string,
  tasks: ProjectTask[],
  nodes: KnowledgeNode[],
  maxMinutes = 60,
  now = new Date()
): DailyPlan {
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const today = now.toISOString().slice(0, 10);

  const candidates: DailyPlanItem[] = [];
  const usedNodeIds = new Set<string>();

  // 优先级 1：高置信盲区
  const blindSpots = [...nodes]
    .filter(isHighConfidenceBlindSpot)
    .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));
  for (const n of blindSpots) {
    const r = getCardRetrievabilityPct(n.fsrs, now);
    usedNodeIds.add(n.id);
    candidates.push({
      id: `dp-blind-${n.id}`,
      title: `盲区修补：复盘「${n.name}」并完成 1 次验证`,
      type: "reinforce",
      completed: false,
      estimatedMinutes: 15,
      retrievability: r,
      reason: `高置信盲区（自评 ${n.selfConfidence}/5 · 保持率 ${r}% · ${formatDueShort(n.fsrs.dueDate, now)}）`,
      linkedNodeId: n.id,
    });
  }

  // 优先级 2：FSRS 到期复习（dueDate <= 今天，按保持率升序）
  const dueNodes = [...nodes]
    .filter((n) => !usedNodeIds.has(n.id) && n.fsrs && n.fsrs.reps > 0 && isCardDue(n.fsrs, now))
    .sort((a, b) => getCardRetrievabilityPct(a.fsrs, now) - getCardRetrievabilityPct(b.fsrs, now));
  for (const n of dueNodes) {
    const r = getCardRetrievabilityPct(n.fsrs, now);
    usedNodeIds.add(n.id);
    candidates.push({
      id: `dp-fsrs-${n.id}`,
      title: `FSRS 到期复习：「${n.name}」`,
      type: "fsrs_due",
      completed: false,
      estimatedMinutes: 15,
      retrievability: r,
      reason: `FSRS 到期（保持率 ${r}% · 稳定度 ${n.fsrs.stability}d · ${formatDueShort(n.fsrs.dueDate, now)}）`,
      linkedNodeId: n.id,
    });
  }

  // 优先级 3：当前项目的未完成里程碑任务
  if (activeProject) {
    const projectTasks = tasks.filter(
      (t) => t.projectId === activeProject.id && t.status !== "done"
    );
    for (const t of projectTasks) {
      candidates.push({
        id: `dp-task-${t.id}`,
        title: t.title,
        type: "project",
        completed: false,
        estimatedMinutes: 20,
        reason: `里程碑任务 · 项目「${activeProject.name}」`,
        linkedProjectId: activeProject.id,
      });
    }
  }

  // 按总时长上限截断（至少保留第 1 条，避免极限上限为空）
  const selected: DailyPlanItem[] = [];
  let totalMinutes = 0;
  for (const item of candidates) {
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
