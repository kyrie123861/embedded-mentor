/**
 * 器件仓 × 能力画像 × Bug 薄弱点 -> 三档项目推荐引擎（仅在用户录入真实器件后生成，禁止假数据）
 */
import type {
  CapabilityDimension,
  DeviceItem,
  KnowledgeNode,
  RecommendedProject,
} from "@/types/models";

const MAX_MODEL_DISPLAY_LEN = 48;

export function isHighConfidenceBlindSpot(node: KnowledgeNode): boolean {
  return node.selfConfidence >= 4 && (node.masteryScore < 65 || node.bugCount >= 2);
}

function sanitizeModelName(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_MODEL_DISPLAY_LEN) return clean;
  return `${clean.slice(0, MAX_MODEL_DISPLAY_LEN - 1)}…`;
}

/**
 * 精准判断某器件是否属于 Linux / ROS 上位机平台：
 * 使用词边界并显式排除 SPI 外设、Raspberry Pi Pico (RP2040 MCU) 等非 Linux 器件。
 */
function isLinuxSbcDevice(device: DeviceItem): boolean {
  const text = `${device.model} ${device.interfaceType} ${device.notes ?? ""}`.toLowerCase();
  if (/\braspberry\s*pi\s*pico\b|\brp2040\b|\brp2350\b/i.test(text)) {
    return false;
  }
  return /\b(?:linux|ros2?|rk35\d\d|rk33\d\d|imx\d+|jetson|orange\s*pi|nano\s*pi|banana\s*pi|raspberry\s*pi|rpi[345]?|beaglebone)\b/i.test(
    text
  );
}

export function generateProjectRecommendations(
  devices: DeviceItem[],
  dimensions: CapabilityDimension[],
  nodes: KnowledgeNode[]
): RecommendedProject[] {
  const validDevices = devices
    .map((d) => ({ ...d, model: sanitizeModelName(d.model ?? "") }))
    .filter((d) => d.model.length > 0);

  if (validDevices.length === 0) return [];

  const deviceText = validDevices
    .map((d) => `${d.model} ${d.interfaceType}`)
    .join(" ")
    .toLowerCase();

  const hasSTM32 = /\bstm32[a-z0-9]*/i.test(deviceText);
  const hasESP32 = /\besp32[a-z0-9-]*/i.test(deviceText);
  const hasLinux = validDevices.some(isLinuxSbcDevice);
  const hasIMU = /\b(?:mpu\d+|imu|icm\d+|bmi\d+|lsm6)\b/i.test(deviceText);

  const weakestDims = [...dimensions]
    .filter((d): d is typeof d & { score: number } => d.score !== null && d.score > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .map((d) => d.dimension);

  const blindSpots = nodes.filter(isHighConfidenceBlindSpot).map((n) => n.name);
  const focusLabel = blindSpots[0] || weakestDims[0] || "外设驱动与串口验证";
  const primaryMcu =
    validDevices.find((d) => d.category === "MCU/主控")?.model || validDevices[0].model;

  return [
    {
      tier: "练手",
      title: `${primaryMcu} 串口协议帧与自检压测模块`,
      goal: `基于你手头的 ${primaryMcu}，聚焦「${focusLabel}」，打通编译烧录、串口日志输出与机器判卷闭环。`,
      skillsTrained: ["串口协议解析", "日志机器判卷", "外设基础驱动"],
      missingDevices: [],
      estimatedCostCny: 0,
      estimatedDays: 3,
      milestones: [
        "M1 跑通工程编译与串口心跳日志",
        "M2 实现指令解析与异常状态打印",
        "M3 连续压测无崩溃判 PASS",
      ],
    },
    {
      tier: "进阶",
      title: hasESP32
        ? `${primaryMcu} 无线遥测与传感器防死锁采集节点`
        : `${primaryMcu} 多外设总线防死锁采集节点`,
      goal: "结合现有器件练透 I2C/SPI 总线异常恢复、定时采样与状态上报。",
      skillsTrained: ["I2C/SPI 总线恢复", "中断与缓冲解耦", "数据采集校验"],
      missingDevices: hasIMU ? [] : ["I2C 温湿度或惯性传感器 (约 ¥15)"],
      estimatedCostCny: hasIMU ? 0 : 15,
      estimatedDays: 7,
      milestones: [
        "M1 完成外设驱动与总线复位恢复",
        "M2 实现周期采样与异常日志诊断",
        "M3 模拟断线/复位故障并验证自愈",
      ],
    },
    {
      tier: "挑战",
      title: hasLinux
        ? "上下位机异构通信与实时故障自诊断平台"
        : hasSTM32 || hasESP32
        ? `${primaryMcu} 闭环控制 + 看门狗安全保护系统`
        : "多节点协同嵌入式系统与全链路验证平台",
      goal: "整合手头全部核心器件，完成带看门狗保护、完整 Bug 复盘与回归压测的综合工程。",
      skillsTrained: ["系统架构分层", "看门狗与掉电保护", "全链路联调验证"],
      missingDevices: ["电源稳压与逻辑分析仪 (可选)"],
      estimatedCostCny: 50,
      estimatedDays: 14,
      milestones: [
        "M1 搭建核心控制/采集主循环与看门狗",
        "M2 完整接入协议通信与状态监控",
        "M3 长时间拷机测试与复盘结项",
      ],
    },
  ];
}
