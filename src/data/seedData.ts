import openSourceKnowledgeRaw from "@/data/openSourceKnowledge.json";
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

const OPEN_SOURCE_DOCS = openSourceKnowledgeRaw as KnowledgeDoc[];

const VENDOR_MANUAL_INDEX_DOCS: KnowledgeDoc[] = [
  {
    id: "doc-manual-stm32",
    title: "STM32F103xx / STM32F4xx 参考手册 (RM0008 / RM0090) 示例索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "ST 官方手册示例索引 · GPIO / NVIC / DMA / TIM / I2C / USART",
    content:
      "芯片系列：STM32F10x / STM32F4xx（ARM Cortex-M3 / M4 常见 MCU）。\n\n高频章节导航：\n- GPIO / AFIO 复用功能配置与时钟门控（RCC）\n- NVIC 嵌套向量中断控制器与 EXTI 外部中断\n- DMA 控制器（通道/流映射、循环模式、半传输/传输完成中断）\n- 通用/高级定时器（TIM PWM、输入捕获、编码器接口）\n- I2C / SPI / USART 寄存器与总线异常恢复\n\n提示：本条目为常见芯片手册示例索引，版权归 STMicroelectronics 所有。请点击下方官方入口下载 PDF 后，在右上角点击「导入 PDF 手册」进行本地按页切分索引。",
    sourceUrl: "https://www.st.com/resource/en/reference_manual/rm0008-stm32f101xx-stm32f102xx-stm32f103xx-stm32f105xx-and-stm32f107xx-advanced-armbased-32bit-mcus-stmicroelectronics.pdf",
    sourceRepo: "STMicroelectronics 官方手册索引",
    license: "厂商版权（仅索引与官方链接）",
    version: "Rev 21",
    chipFamily: "STM32/Cortex-M",
    peripheral: "DMA",
    protocol: "UART/I2C/SPI",
    tags: ["STM32", "RM0008", "RM0090", "DMA", "DMA 中断", "TIM", "USART", "手册", "ST"],
  },
  {
    id: "doc-manual-esp32",
    title: "ESP32 / ESP32-S3 技术参考手册 (TRM) 示例索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "Espressif 官方手册示例索引 · GPIO / UART / I2C / GDMA / Partition Table",
    content:
      "芯片系列：ESP32 / ESP32-S3 / ESP32-C3（Wi-Fi + BLE 常见无线 MCU）。\n\n高频章节导航：\n- IO MUX 与 GPIO 矩阵引脚重映射\n- GDMA 通用直接内存访问通道控制器\n- FreeRTOS SMP 双核任务调度与看门狗（TWDT / IWDT）\n- Guru Meditation Panic 回溯与分区表（Partition Table）\n\n提示：本条目为常见芯片手册示例索引，下载官方 PDF 后可直接在本机按页导入索引。",
    sourceUrl: "https://docs.espressif.com/projects/esp-idf/",
    sourceRepo: "Espressif 官方手册索引",
    license: "厂商版权（仅索引与官方链接）",
    version: "TRM v1.x",
    chipFamily: "ESP32",
    peripheral: "UART",
    protocol: "UART/I2C/SPI",
    tags: ["ESP32", "ESP32-S3", "ESP32-C3", "ESP-IDF", "GDMA", "Guru Meditation", "手册"],
  },
  {
    id: "doc-manual-rp2040",
    title: "RP2040 / Raspberry Pi Pico 数据手册示例索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "Raspberry Pi 官方手册示例索引 · Dual Cortex-M0+ / PIO / DMA / UART",
    content:
      "芯片系列：RP2040 / RP2350（双核 Cortex-M 常见教学与创客主控）。\n\n高频章节导航：\n- 系统总线、SRAM 分区与 XIP QSPI Flash 启动流程\n- PIO 可编程 I/O 状态机（自定义高速时序协议）\n- 12 通道 DMA 控制器链式触发与中断\n- UART / SPI / I2C / PWM 外设寄存器与 Pico SDK 入口\n\n提示：本条目为常见芯片手册示例索引，请从官方入口获取 PDF 后在本机切分索引。",
    sourceUrl: "https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf",
    sourceRepo: "Raspberry Pi 官方手册索引",
    license: "厂商版权（仅索引与官方链接）",
    version: "RP2040 Datasheet",
    chipFamily: "RP2040/Cortex-M",
    peripheral: "PIO/DMA",
    protocol: "UART/I2C/SPI",
    tags: ["RP2040", "Pico", "PIO", "DMA", "Cortex-M0+", "手册"],
  },
  {
    id: "doc-manual-gd32",
    title: "GD32F10x / GD32F4xx 用户手册示例索引",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "GigaDevice 官方手册示例索引 · 时钟树 / DMA / ADC / CAN / 迁移注意",
    content:
      "芯片系列：GD32F103 / GD32F407（国产 Cortex-M 常见主流替代 MCU）。\n\n高频章节导航：\n- RCU 时钟配置与高频主频下的 Flash 等待周期差异\n- DMA 通道请求映射、USART/I2C/SPI 与 bxCAN 总线配置\n- 硬件兼容与软件驱动迁移常见注意事项（复位时序、I2C 时序、ADC 采样周期）\n\n提示：本条目为常见芯片手册示例索引，请从官方入口下载对应型号 PDF 后导入本地索引。",
    sourceUrl: "https://www.gigadevice.com.cn/product/mcu",
    sourceRepo: "GigaDevice 官方手册索引",
    license: "厂商版权（仅索引与官方链接）",
    version: "User Manual",
    chipFamily: "GD32/Cortex-M",
    peripheral: "DMA/CAN",
    protocol: "UART/I2C/SPI/CAN",
    tags: ["GD32", "GD32F103", "GD32F407", "Cortex-M", "CAN", "手册"],
  },
  {
    id: "doc-manual-linux-sbc",
    title: "嵌入式 Linux 单板机通用手册示例索引（树莓派 / i.MX6ULL / RK 系列）",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "嵌入式 Linux 通用示例索引 · U-Boot / DeviceTree / TTY / 传感器接入",
    content:
      "适用平台：常见 ARM Cortex-A 嵌入式 Linux 单板机（如 Raspberry Pi、NXP i.MX6ULL、Rockchip RK 系列等，本条目为通用示例索引）。\n\n高频章节导航：\n- U-Boot → Linux Kernel → RootFS 启动链路与设备树（Device Tree）节点配置\n- 串口 TTY（`/dev/ttyS*` / `/dev/ttyUSB*`）权限与 `udev` 持久化规则\n- I2C / SPI / GPIO 字符设备驱动（`gpiod` / `spidev` / `i2c-dev`）\n- 常见外接传感器/激光雷达帧协议解析与 ROS 2 驱动节点接入\n\n提示：请根据自己实际使用的开发板芯片从厂商官网下载 TRM PDF，点击右上角「导入 PDF 手册」生成专属本地页码索引。",
    sourceUrl: "https://docs.kernel.org/",
    sourceRepo: "嵌入式 Linux 通用示例索引",
    license: "仅索引与官方入口（示例模板）",
    version: "通用示例",
    chipFamily: "嵌入式Linux",
    peripheral: "ROS2/传感器",
    protocol: "UART/ROS2",
    tags: ["Linux", "DeviceTree", "设备树", "i.MX6ULL", "树莓派", "ROS2", "手册", "示例索引"],
  },
];

export const INITIAL_KNOWLEDGE_DOCS: KnowledgeDoc[] = [
  ...OPEN_SOURCE_DOCS,
  ...VENDOR_MANUAL_INDEX_DOCS,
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
  serialPort: "",
  baudRate: 115200,
  probeDetected: null,
  sshHost: "",
  sshOnline: false,
  mode: "live",
};
