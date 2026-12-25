/**
 * 器件仓 × 能力画像 × Bug 薄弱点 -> 三档项目推荐引擎（仅在用户录入真实器件后生成，禁止假数据）
 */
import type {
  CapabilityDimension,
  DeviceItem,
  KnowledgeNode,
  RecommendedProject,
} from "@/types/models";

export function isHighConfidenceBlindSpot(node: KnowledgeNode): boolean {
  return node.selfConfidence >= 4 && (node.masteryScore < 65 || node.bugCount >= 2);
}

export function generateProjectRecommendations(
  devices: DeviceItem[],
  dimensions: CapabilityDimension[],
  nodes: KnowledgeNode[]
): RecommendedProject[] {
  if (devices.length === 0) return [];

  const deviceText = devices.map((d) => `${d.model} ${d.interfaceType}`).join(" ").toLowerCase();
  const hasSTM32 = deviceText.includes("stm32");
  const hasESP32 = deviceText.includes("esp32");
  const hasLinux = deviceText.includes("linux") || deviceText.includes("pi") || deviceText.includes("ros");
  const hasIMU = deviceText.includes("mpu") || deviceText.includes("imu");

  const weakestDims = [...dimensions]
    .filter((d): d is typeof d & { score: number } => d.score !== null && d.score > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .map((d) => d.dimension);

  const blindSpots = nodes.filter(isHighConfidenceBlindSpot).map((n) => n.name);
  const focusLabel = blindSpots[0] || weakestDims[0] || "外设驱动与串口验证";
  const primaryMcu =
    devices.find((d) => d.category === "MCU/主控")?.model || devices[0].model;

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
