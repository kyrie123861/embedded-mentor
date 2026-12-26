/**
 * 单对话框专家自动路由与有效供应商回退引擎
 * 优先级：@手动指定 > 手动锁定专家 > 问题内容自动语义打分 > 当前工程类型默认
 */
import type { ExpertRole, ProjectType, ProviderConfig } from "@/types/models";

export interface ExpertRouteResult {
  role: ExpertRole;
  source: "mention" | "locked" | "auto";
  reason: string;
  cleanPrompt: string;
}

const MENTION_PATTERNS: Array<{ role: ExpertRole; re: RegExp; label: string }> = [
  {
    role: "hardware",
    re: /^@(?:硬件专家|硬件|hw)(?=$|[\s:：,，])[\s:：,，]*/i,
    label: "硬件专家",
  },
  {
    role: "firmware",
    re: /^@(?:固件专家|固件|mcu|fw)(?=$|[\s:：,，])[\s:：,，]*/i,
    label: "固件专家",
  },
  {
    role: "linux-ros",
    re: /^@(?:linux-ros专家|linux-ros|linux专家|ros专家|ros2|ros|linux|上位机)(?=$|[\s:：,，])[\s:：,，]*/i,
    label: "Linux-ROS 专家",
  },
  {
    role: "testing",
    re: /^@(?:测试验证专家|测试专家|测试|验证|qa)(?=$|[\s:：,，])[\s:：,，]*/i,
    label: "测试验证专家",
  },
];

const ROLE_KEYWORDS: Record<ExpertRole, Array<[RegExp, number]>> = {
  testing: [
    [/测试用例|单元测试|集成测试|回归测试|压力测试|压测|边界测试|稳定性测试/i, 4],
    [/机器判卷|判卷|验收标准|验收用例|自检用例|自检|故障注入|覆盖率|断言|benchmark|hil\b/i, 3.5],
    [/验证方案|测试方案|怎么测|如何测|如何验证|复现步骤|pass|fail|timeout/i, 2.5],
  ],
  "linux-ros": [
    [/ros\s*2?|tf2|rviz|nav2|slam|colcon|catkin|urdf|launch\.py|话题|topic/i, 4],
    [/linux|devicetree|设备树|\.dts\b|内核|kernel|驱动模块|insmod|modprobe|udev|epoll|systemd|buildroot|yocto/i, 3.5],
    [/ttyusb|ttyacm|上位机|ssh|交叉编译|树莓派|rk3568|imx6ull|socketcan/i, 2.5],
  ],
  hardware: [
    [/原理图|pcb|布线|走线|阻抗匹配|差分线|铺铜|封装|bom/i, 4],
    [/供电|电源|ldo|dc-?dc|buck|boost|退耦|去耦|滤波电容|上拉电阻|下拉电阻|电平转换|分压/i, 3.5],
    [/mosfet|mos管|三极管|运放|晶振|复位电路|esd|emc|emi|示波器|逻辑分析仪|波形|信号完整性/i, 3],
    [/虚焊|短路|共地|压降|纹波|电流|功耗|发热|烧芯片|3\.3v|5v|1\.8v|开漏|推挽|选型/i, 2.2],
  ],
  firmware: [
    [/hardfault|cfsr|hfsr|bfar|mmfar|busfault|memmanage|usagefault|guru meditation/i, 4.5],
    [/stm32|esp32|gd32|rp2040|cortex-?m|hal_|ll_|freertos|rt-?thread|zephyr|rtos/i, 3.5],
    [/dma|nvic|isr|中断|优先级反转|互斥量|信号量|队列|栈溢出|看门狗|iwdg|wwdg|systick/i, 3.5],
    [/定时器|tim\d|pwm|adc|dac|寄存器|时钟树|rcc|bootloader|链接脚本|flash|cndtr|idle|环形缓冲/i, 3],
    [/usart|uart|i2c|spi|can|gpio|固件|代码|指针|volatile|内存对齐|驱动初始化/i, 2],
  ],
};

export function resolveExpertForPrompt(
  rawPrompt: string,
  options?: {
    lockedRole?: ExpertRole | null;
    projectType?: ProjectType;
  }
): ExpertRouteResult {
  const trimmed = rawPrompt.trim();

  // 1. 显式 @ 指定（最高优先级，支持单次点名）
  for (const m of MENTION_PATTERNS) {
    if (m.re.test(trimmed)) {
      const cleaned = trimmed.replace(m.re, "").trim() || trimmed;
      return {
        role: m.role,
        source: "mention",
        reason: `通过 @ 手动指定「${m.label}」`,
        cleanPrompt: cleaned,
      };
    }
  }

  // 2. 手动锁定模式
  if (options?.lockedRole) {
    return {
      role: options.lockedRole,
      source: "locked",
      reason: "已手动锁定该专家视角",
      cleanPrompt: trimmed,
    };
  }

  // 3. 自动内容打分路由
  const scores: Record<ExpertRole, number> = {
    hardware: 0,
    firmware: 0,
    "linux-ros": 0,
    testing: 0,
  };

  for (const role of Object.keys(ROLE_KEYWORDS) as ExpertRole[]) {
    for (const [re, weight] of ROLE_KEYWORDS[role]) {
      if (re.test(trimmed)) {
        scores[role] += weight;
      }
    }
  }

  const ranked = (Object.entries(scores) as Array<[ExpertRole, number]>).sort(
    (a, b) => b[1] - a[1]
  );

  if (ranked[0][1] > 0) {
    return {
      role: ranked[0][0],
      source: "auto",
      reason: "根据问题内容自动路由",
      cleanPrompt: trimmed,
    };
  }

  // 4. 泛问按当前工程类型默认兜底
  const fallbackRole: ExpertRole =
    options?.projectType === "ros2" || options?.projectType === "linux-app"
      ? "linux-ros"
      : options?.projectType === "kicad"
      ? "hardware"
      : "firmware";

  return {
    role: fallbackRole,
    source: "auto",
    reason: "按当前工程类型自动路由",
    cleanPrompt: trimmed,
  };
}

/**
 * 解析当前专家实际生效的模型供应商：
 * 1. 若该专家配置了模型覆盖且该覆盖供应商已配置 key -> 优先使用覆盖供应商
 * 2. 否则若当前主供应商已配置 key -> 使用主供应商
 * 3. 否则自动回退到任意已配置 key 的供应商（确保新增带 key 自定义供应商后专家直接在线）
 */
export function resolveEffectiveProvider(
  providers: ProviderConfig[],
  expertModelOverrides: Partial<Record<ExpertRole, string>>,
  role: ExpertRole
): {
  provider: ProviderConfig | undefined;
  isFallback: boolean;
  source: "override" | "primary" | "fallback" | "none";
} {
  const overrideId = expertModelOverrides[role];
  if (overrideId) {
    const ov = providers.find((p) => p.id === overrideId);
    if (ov?.hasKey) {
      return { provider: ov, isFallback: false, source: "override" };
    }
  }

  const primary = providers.find((p) => p.isPrimary);
  if (primary?.hasKey) {
    return { provider: primary, isFallback: false, source: "primary" };
  }

  const anyReady = providers.find((p) => p.hasKey);
  if (anyReady) {
    return { provider: anyReady, isFallback: true, source: "fallback" };
  }

  return { provider: primary ?? providers[0], isFallback: false, source: "none" };
}
