import type {
  DrillExercise,
  HardwareStatus,
  KnowledgeDoc,
  ProviderConfig,
  QuoteItem,
} from "@/types/models";

/**
 * 公共产品资产（不含任何个人项目、预置 Bug、预置器件或假数据）
 */

export const ENGINEERING_QUOTES: QuoteItem[] = [
  {
    text: "光说不练假把式，把代码和串口日志给我看。",
    author: "Linus Torvalds · 改写",
    tag: "调试方法",
  },
  {
    text: "别猜寄存器里是什么值，去读 CFSR 和示波器。",
    author: "固件老兵守则 #04",
    tag: "固件开发",
  },
  {
    text: "能用机器判卷的，绝不靠感觉说「应该没问题」。",
    author: "嵌入式验证第一律",
    tag: "调试方法",
  },
  {
    text: "I2C 没波形先查上拉电阻和地线，再怀疑芯片坏了。",
    author: "硬件排障备忘 #12",
    tag: "通信协议",
  },
  {
    text: "把每一次 HardFault 记进图谱，下一次它就只是 30 秒的事。",
    author: "项目陪跑准则",
    tag: "固件开发",
  },
  {
    text: "AI 替你写完的代码，不代表你长进了；你讲清根因的那一刻才算。",
    author: "EMBEDDED MENTOR",
    tag: "通用",
  },
];

export const INITIAL_PROVIDERS: ProviderConfig[] = [
  {
    id: "prov-deepseek",
    name: "DeepSeek",
    preset: "deepseek",
    apiFormat: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    availableModels: ["deepseek-chat", "deepseek-reasoner"],
    isPrimary: true,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-qwen",
    name: "通义千问 (DashScope)",
    preset: "qwen",
    apiFormat: "openai",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    availableModels: ["qwen-plus", "qwen-max", "qwen-coder-plus"],
    isPrimary: false,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-zhipu",
    name: "智谱清言 (GLM)",
    preset: "zhipu",
    apiFormat: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-plus",
    availableModels: ["glm-4-plus", "glm-4-flash"],
    isPrimary: false,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-kimi",
    name: "Kimi (Moonshot)",
    preset: "kimi",
    apiFormat: "openai",
    baseUrl: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-32k",
    availableModels: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
    isPrimary: false,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-openai",
    name: "OpenAI",
    preset: "openai",
    apiFormat: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    availableModels: ["gpt-4o-mini", "gpt-4o", "o3-mini"],
    isPrimary: false,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-anthropic",
    name: "Anthropic (Claude)",
    preset: "anthropic",
    apiFormat: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-sonnet-4-20250514",
    availableModels: ["claude-sonnet-4-20250514", "claude-3-5-haiku-20241022"],
    isPrimary: false,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
  {
    id: "prov-ollama",
    name: "Ollama (本地模型)",
    preset: "ollama",
    apiFormat: "openai",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5-coder:7b",
    availableModels: ["qwen2.5-coder:7b", "deepseek-r1:8b", "llama3.1:8b"],
    isPrimary: false,
    hasKey: false, // 需用户主动启用，不默认假装已就绪
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
    lastTestStatus: "idle",
  },
];

export const INITIAL_KNOWLEDGE_DOCS: KnowledgeDoc[] = [
  {
    id: "doc-hardfault",
    title: "ARM Cortex-M HardFault 故障寄存器速查",
    layer: "public",
    category: "错误码与崩溃",
    chapter: "ARM Cortex-M3/M4 TRM · §4.3 CFSR / HFSR / BFAR",
    content:
      "HardFault 触发后优先读取 SCB->HFSR (0xE000ED2C) 与 SCB->CFSR (0xE000ED28)。\n" +
      "- HFSR[30] FORCED=1：表示由 MemManage/BusFault/UsageFault 升级而来，必须继续查看 CFSR。\n" +
      "- CFSR[15:8] BFSR (BusFault)：bit1 PRECISERR=1 表示精确数据总线错误，此时若 bit7 BFARVALID=1，SCB->BFAR (0xE000ED38) 即为触发访问违例的精确地址（如 0x00000008 多为空指针成员解引用）。\n" +
      "- CFSR[31:16] UFSR (UsageFault)：bit9 DIVBYZERO 除零，bit8 UNALIGNED 非对齐访问，bit0 UNDEFINSTR 非法指令。\n" +
      "- 配合异常入栈帧（R0-R3, R12, LR, PC, xPSR）中的 PC 地址使用 arm-none-eabi-addr2line -e firmware.elf -a -f <PC> 可直接映射至源码文件与行号。",
    license: "Apache-2.0 / CMSIS 公开资料整理",
    version: "2026.12.1",
    tags: ["HardFault", "CFSR", "HFSR", "BFAR", "PRECISERR", "Cortex-M", "空指针"],
  },
  {
    id: "doc-uart-dma",
    title: "UART 空闲中断 (IDLE) + DMA 环形缓冲防踩坑指南",
    layer: "public",
    category: "外设范例",
    chapter: "STM32F10xxx RM0008 · §13.3 DMA & §27.3 USART",
    content:
      "高速不定长串口帧接收推荐使用 DMA 循环模式（Circular）配合 USART IDLE 空闲中断：\n" +
      "1. 写指针计算：write_pos = BUF_SIZE - __HAL_DMA_GET_COUNTER(huart->hdmarx)。\n" +
      "2. 必须处理回绕情况：当 write_pos < read_pos 时分两段拷贝（[read_pos, BUF_SIZE) 与 [0, write_pos)），严禁直接线性指针偏移越界。\n" +
      "3. 中断与主循环并发：读取 write_pos 时需短临界区保护或采用单生产者单消费者无锁原子索引，防止半帧解析或传入 NULL 帧指针。\n" +
      "4. STM32F1 清除 IDLE 标志顺序：先读 SR 再读 DR（HAL 库可调用 __HAL_UART_CLEAR_IDLEFLAG）。",
    license: "CC-BY-4.0 自建种子库",
    version: "2026.12.1",
    tags: ["UART", "USART", "DMA", "IDLE", "环形缓冲", "丢帧", "STM32"],
  },
  {
    id: "doc-i2c-lock",
    title: "I2C 协议时序与总线死锁 (SDA 卡低) 排查树",
    layer: "public",
    category: "协议速查",
    chapter: "I2C-bus Specification UM10204 · §3.1.16 Bus Clear",
    content:
      "I2C 为开漏输出总线，SDA/SCL 必须外接上拉电阻（3.3V 400kHz 常用 2.2kΩ~4.7kΩ）。\n" +
      "常见死锁场景：主机在从机发送数据低电平位期间发生复位，从机持续拉低 SDA 等待后续 SCL 脉冲，导致主机 HAL_I2C 始终报 HAL_BUSY。\n" +
      "标准恢复流程（Bus Clear）：初始化 I2C 外设前，先将 SCL/SDA 设为 GPIO 开漏输出，输出 9 个 SCL 时钟脉冲，检测 SDA 释放为高电平后发送一个 STOP 条件，再切回 I2C 复用功能。",
    license: "CC-BY-4.0 自建种子库",
    version: "2026.12.1",
    tags: ["I2C", "HAL_BUSY", "死锁", "上拉电阻", "SDA"],
  },
  {
    id: "doc-watchdog-brownout",
    title: "看门狗复位 (IWDG)、掉电 (Brownout) 与栈溢出诊断",
    layer: "public",
    category: "错误码与崩溃",
    chapter: "嵌入式可靠性调试手册 · §2.4 复位源判定",
    content:
      "上电第一步应读取 RCC->CSR 复位标志并打印：\n" +
      "- IWDGRSTF：独立看门狗超时，多因死循环、阻塞式 HAL_Delay 在高优先级中断调用或外设卡死。\n" +
      "- BORRSTF / PORRSTF：电源跌落掉电，常见于大电流负载启动瞬间拉垮 5V/3.3V 轨，需在电源入口加 470uF 电解 + 100nF 陶瓷退耦电容。\n" +
      "- 栈溢出特征：局部变量被静默篡改或返回地址异常跳入 HardFault；可在 FreeRTOS 开启 configCHECK_FOR_STACK_OVERFLOW=2 或在裸机填充 0xA5A5A5A5 水位线检测。",
    license: "CC-BY-4.0 自建种子库",
    version: "2026.12.1",
    tags: ["Watchdog", "IWDG", "Brownout", "掉电", "栈溢出", "RCC"],
  },
  {
    id: "doc-ros2-tf",
    title: "ROS 2 TF2 坐标变换与传感器时间戳同步要点",
    layer: "public",
    category: "调试方法论",
    chapter: "ROS 2 Humble Documentation · tf2 & Navigation2",
    content:
      "Nav2 报错 Extrapolation Error looking up robot pose 通常源于两类原因：\n" +
      "1. /scan 与 /odom 时间戳不同源（例如串口数据到达上位机时延迟抖动超过 transform_tolerance）。\n" +
      "2. 静态变换 base_link -> laser_frame 未发布或周期过慢。\n" +
      "排查命令：ros2 run tf2_tools view_frames 检查树连通性；ros2 topic delay /scan 与 /odom 对比时间戳偏移。",
    license: "Apache-2.0 / ROS 2 Docs 摘要",
    version: "2026.12.1",
    tags: ["ROS2", "TF2", "Nav2", "Extrapolation", "时间戳"],
  },
  {
    id: "doc-manual-stm32",
    title: "STM32F103xx 参考手册 (RM0008) 官方索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "ST 官方手册索引 · §9 GPIO / §10 NVIC / §13 DMA / §14 TIM / §27 USART",
    content:
      "芯片系列：STM32F101/102/103/105/107。\n" +
      "高频章节索引：\n- §9 通用和复用功能 I/O (GPIO/AFIO)\n- §10 中断和事件 (NVIC/EXTI)\n- §13 DMA 控制器\n- §14 高级控制定时器 (TIM1/TIM8)\n- §26 I2C 接口\n- §27 通用同步异步收发器 (USART)\n提示：版权归 STMicroelectronics 所有，点击下方官方入口下载 PDF 后可导入个人知识层。",
    sourceUrl: "https://www.st.com/resource/en/reference_manual/rm0008-stm32f101xx-stm32f102xx-stm32f103xx-stm32f105xx-and-stm32f107xx-advanced-armbased-32bit-mcus-stmicroelectronics.pdf",
    license: "厂商版权（仅索引与官方链接）",
    version: "Rev 21",
    tags: ["STM32", "RM0008", "手册", "ST"],
  },
  {
    id: "doc-manual-esp32",
    title: "ESP32-S3 技术参考手册 & ESP-IDF 指南索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "Espressif 官方文档索引 · GPIO / UART / I2C / Wi-Fi / Partition Table",
    content:
      "涵盖 ESP32-S3 外设寄存器、FreeRTOS SMP 调度、Guru Meditation Panic 解码、分区表与 OTA 升级。ESP-IDF 文档采用 Apache-2.0 协议。",
    sourceUrl: "https://docs.espressif.com/projects/esp-idf/",
    license: "Apache-2.0 / 厂商索引",
    version: "IDF v5.x",
    tags: ["ESP32", "ESP32-S3", "ESP-IDF", "Guru Meditation", "手册"],
  },
  {
    id: "doc-manual-linux-sbc",
    title: "嵌入式 Linux SBC 与外设总线文档索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "Linux Kernel Documentation · Device Tree / TTY / I2C / SPI",
    content:
      "涵盖嵌入式 Linux 设备树配置、udev 串口固定别名规则、termios 串口编程与常见传感器协议排查入口。",
    sourceUrl: "https://docs.kernel.org",
    license: "GPL-2.0（仅索引与官方链接）",
    version: "6.x",
    tags: ["Linux", "DeviceTree", "udev", "UART", "手册"],
  },
];

/**
 * 能力画像初始「摸底测评」公共题库（3 道机器判卷基础题，用于首次生成能力基线）
 */
export const BASELINE_ASSESSMENT_DRILLS: DrillExercise[] = [
  {
    id: "base-drill-1",
    knowledgeNodeId: "base-fw",
    knowledgeNodeName: "固件开发 · Cortex-M 异常定位",
    type: "manual-qa",
    prompt:
      "MCU 发生 HardFault，读出 SCB->CFSR=0x00008200（PRECISERR=1, BFARVALID=1），SCB->BFAR=0x00000008。请判断故障大类及最可能的 C 代码根因。",
    contextSnippet:
      "SCB->CFSR = 0x00008200\nSCB->BFAR = 0x00000008",
    expectedPattern: "(BusFault|PRECISERR|总线).*(空指针|NULL|0x08|解引用)",
    hint: "BFAR=0x08 距离 0 地址仅 8 字节，典型对应 NULL 结构体指针成员访问。",
    manualRef: "ARM Cortex-M3/M4 TRM §4.3 CFSR/BFAR",
    status: "pending",
  },
  {
    id: "base-drill-2",
    knowledgeNodeId: "base-proto",
    knowledgeNodeName: "通信协议 · I2C 总线死锁恢复",
    type: "code-fix",
    prompt:
      "MCU 热复位后 I2C 总线卡死在 BUSY，测得 SDA 被从机持续拉低。写出初始化 I2C 外设前恢复总线的关键动作（需含时钟脉冲数与结束条件）。",
    contextSnippet: "void I2C_BusClear(void) { /* 释放被从机拉低的 SDA */ }",
    expectedPattern: "(9|九).*(SCL|脉冲|时钟).*(STOP|停止)",
    hint: "参考 I2C-bus Specification UM10204 §3.1.16 Bus Clear 标准流程。",
    manualRef: "I2C-bus Specification UM10204 §3.1.16",
    status: "pending",
  },
  {
    id: "base-drill-3",
    knowledgeNodeId: "base-debug",
    knowledgeNodeName: "调试方法 · 串口无输出排查",
    type: "manual-qa",
    prompt:
      "新板卡首次烧录固件后串口监视器完全无输出，请写出最优先排查的 2 个硬件或配置检查项。",
    contextSnippet: "Target: MCU -> USB-TTL -> PC COM Port",
    expectedPattern: "(波特率|TX|RX|接线|供电|共地|复位|晶振|串口)",
    hint: "先确认供电/共地与 TX-RX 交叉接线，再核对波特率与复位引脚。",
    manualRef: "嵌入式调试方法论 · 分层定位法",
    status: "pending",
  },
];

export const INITIAL_HARDWARE_STATUS: HardwareStatus = {
  serialConnected: false,
  serialPort: "COM3",
  baudRate: 115200,
  probeDetected: null,
  sshHost: "",
  sshOnline: false,
  mode: "live",
};
