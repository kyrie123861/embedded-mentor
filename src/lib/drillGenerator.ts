/**
 * 真实工程代码自动出题引擎 + 知识条目联动攻坚题生成器
 * 四类机器判卷题型：
 *   1. predict-serial   预测串口输出
 *   2. code-fix         代码找茬
 *   3. param-calc       参数计算（时钟/波特率/定时器/DMA）
 *   4. waveform-timing  波形/时序判读（UART/I2C/SPI/PWM）
 * 每道题严格标注来源文件（sourceFile）与关联知识点（knowledgeNodeId），答对/答错喂 FSRS 卡片。
 */
import type {
  DrillExercise,
  DrillType,
  ExamQuestion,
  KnowledgeDoc,
  KnowledgeNode,
  Project,
  ProjectSourceSample,
} from "@/types/models";

export const DRILL_TYPE_LABEL: Record<DrillType, string> = {
  "predict-serial": "预测串口输出",
  "code-fix": "代码找茬",
  "param-calc": "参数计算",
  "waveform-timing": "波形/时序判读",
  "manual-qa": "手册核验",
};

function extractSnippetAround(content: string, matchIndex: number, radiusLines = 5): string {
  const lines = content.split(/\r?\n/);
  let offset = 0;
  let hitLine = 0;
  for (let i = 0; i < lines.length; i++) {
    offset += lines[i].length + 1;
    if (offset >= matchIndex) {
      hitLine = i;
      break;
    }
  }
  const start = Math.max(0, hitLine - 2);
  const end = Math.min(lines.length, hitLine + radiusLines);
  return lines
    .slice(start, end)
    .map((l, idx) => `${String(start + idx + 1).padStart(3, " ")} | ${l}`)
    .join("\n");
}

function findSampleByRegex(
  samples: ProjectSourceSample[],
  re: RegExp
): { sample: ProjectSourceSample; match: RegExpExecArray } | null {
  for (const sample of samples) {
    const m = re.exec(sample.content);
    if (m) return { sample, match: m };
  }
  return null;
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ensureValidRegexPattern(pattern: string, fallback = ".{4,}"): string {
  try {
    // 校验可安全编译为正则，绝不向判卷器输出非法正则
    new RegExp(pattern, "i");
    return pattern;
  } catch {
    return fallback;
  }
}

function safePositiveNumber(val: number | undefined, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? val : fallback;
}

/**
 * 从导入工程的真实源码 + 工程档案自动生成 4 类机器判卷攻坚题
 */
export function generateProjectCodeDrills(
  project: Project,
  nodes: KnowledgeNode[]
): DrillExercise[] {
  const pid = project.id;
  const samples = project.profile.sourceSamples ?? [];
  const keyParams = project.profile.keyParams;
  const chip = project.profile.chip;
  const rawBaud = keyParams?.baudRates?.find((b) => Number.isFinite(b) && b > 0);
  const baud = safePositiveNumber(rawBaud ?? project.profile.baudRate, 115200);

  const fwNode = nodes[0] ?? {
    id: `kn-${pid}-1`,
    name: `${chip.split(" ")[0]} 外设与固件`,
  };
  const protoNode = nodes[1] ?? fwNode;
  const debugNode = nodes[2] ?? fwNode;

  const drills: DrillExercise[] = [];

  // ---------- 1. 预测串口输出（predict-serial） ----------
  const printHit = findSampleByRegex(
    samples,
    /(?:printf|ESP_LOG[IWE]|HAL_UART_Transmit|Serial\.println|lcd_show_string)\s*\(([^;\n]{2,100})\)/
  );
  if (printHit) {
    const { sample, match } = printHit;
    const snippet = extractSnippetAround(sample.content, match.index, 6);
    const literalMatch = match[1].match(/"([^"]{2,60})"/);
    const literal = literalMatch?.[1]?.replace(/\\r|\\n/g, "").trim();
    const escapedFull = literal ? escapeRegexLiteral(literal.slice(0, 24)) : "";
    const firstWordRaw = literal?.split(/\s+/)[0] ?? "";
    const escapedFirst = firstWordRaw ? escapeRegexLiteral(firstWordRaw.slice(0, 18)) : "";
    const expectedPattern = ensureValidRegexPattern(
      literal
        ? escapedFirst && escapedFirst !== escapedFull
          ? `(${escapedFull}|${escapedFirst})`
          : `(${escapedFull})`
        : "(输出|打印|波特率|字节|字符串)",
      "(输出|打印|波特率|字节|字符串)"
    );
    drills.push({
      id: `drill-${pid}-predict`,
      projectId: pid,
      knowledgeNodeId: debugNode.id,
      knowledgeNodeName: debugNode.name,
      type: "predict-serial",
      sourceFile: sample.relPath,
      prompt: `阅读工程源码「${sample.relPath}」中的输出调用片段，在 ${baud} bps 串口监视器或显示端上，这段代码执行后会输出什么核心文本/状态？`,
      contextSnippet: `// 来源文件：${sample.relPath}\n${snippet}`,
      expectedPattern,
      hint: literal
        ? `注意字符串字面量 "${literal}" 以及格式化占位符对应的变量值。`
        : "检查发送缓冲区内容、长度参数以及串口波特率是否与上位机一致。",
      manualRef: `工程源码 · ${sample.relPath}`,
      status: "pending",
    });
  } else {
    const fallbackFile = samples[0]?.relPath ?? project.profile.detectedFiles[0] ?? "main.c";
    drills.push({
      id: `drill-${pid}-predict`,
      projectId: pid,
      knowledgeNodeId: debugNode.id,
      knowledgeNodeName: debugNode.name,
      type: "predict-serial",
      sourceFile: fallbackFile,
      prompt: `针对「${project.name}」（${chip}，串口 ${baud} bps），若初始化完成后通过串口打印启动自检帧 [BOOT_OK] 并进入主循环，但上位机只看到乱码，最可能的配置偏差是什么？`,
      contextSnippet: `// 来源文件：${fallbackFile}\nTarget: ${chip}\nConfigured BaudRate: ${baud} bps (8N1)`,
      expectedPattern: "(波特率|时钟|HSE|PLL|8N1|不匹配|分频)",
      hint: "串口乱码最常见原因是上位机波特率与固件不一致，或 MCU 系统时钟（HSE/PLL）配置与实际晶振不符。",
      manualRef: `工程档案 · ${fallbackFile}`,
      status: "pending",
    });
  }

  // ---------- 2. 代码找茬（code-fix） ----------
  const dmaHit = findSampleByRegex(
    samples,
    /(DMA_CIRCULAR|HAL_UART_Receive_DMA|__HAL_DMA_GET_COUNTER|DMA1_Channel\d+|DMA2_Stream\d+|IRQHandler)/
  );
  const i2cHit = findSampleByRegex(samples, /(HAL_I2C_|I2C_Init|i2c_master)/);
  const delayHit = findSampleByRegex(samples, /(HAL_Delay|vTaskDelay|while\s*\(\s*1\s*\))/);

  if (dmaHit) {
    const { sample, match } = dmaHit;
    const snippet = extractSnippetAround(sample.content, match.index, 7);
    drills.push({
      id: `drill-${pid}-fix`,
      projectId: pid,
      knowledgeNodeId: fwNode.id,
      knowledgeNodeName: fwNode.name,
      type: "code-fix",
      sourceFile: sample.relPath,
      prompt: `审查「${sample.relPath}」中的 DMA / 中断处理逻辑：在高速不定长接收或中断回调中，如果直接操作缓冲区或忽略标志位清除/回绕边界，会引发什么隐患？请写出关键修复要点。`,
      contextSnippet: `// 来源文件：${sample.relPath}\n${snippet}`,
      expectedPattern: "(回绕|环形|临界区|volatile|标志|IDLE|SR|DR|越界|溢出|回调|中断)",
      hint: "重点排查：1) DMA Circular 环形缓冲写指针回绕拆两段拷贝；2) 共享索引加 volatile/临界区保护；3) 中断标志按手册顺序清除。",
      manualRef: `工程源码 · ${sample.relPath}`,
      status: "pending",
    });
  } else if (i2cHit) {
    const { sample, match } = i2cHit;
    const snippet = extractSnippetAround(sample.content, match.index, 7);
    drills.push({
      id: `drill-${pid}-fix`,
      projectId: pid,
      knowledgeNodeId: protoNode.id,
      knowledgeNodeName: protoNode.name,
      type: "code-fix",
      sourceFile: sample.relPath,
      prompt: `审查「${sample.relPath}」中的 I2C 调用：若主控在通信中途复位导致从机拉低 SDA 触发 HAL_BUSY 死锁，代码应如何增加总线恢复逻辑？`,
      contextSnippet: `// 来源文件：${sample.relPath}\n${snippet}`,
      expectedPattern: "(9|九).*(SCL|时钟|脉冲)|(STOP|停止|GPIO|开漏|超时)",
      hint: "在 I2C 初始化前切 GPIO 开漏发 9 个 SCL 脉冲释放 SDA，再发 STOP 条件，同时给 I2C 调用设置有限超时。",
      manualRef: `工程源码 · ${sample.relPath}`,
      status: "pending",
    });
  } else if (delayHit) {
    const { sample, match } = delayHit;
    const snippet = extractSnippetAround(sample.content, match.index, 7);
    drills.push({
      id: `drill-${pid}-fix`,
      projectId: pid,
      knowledgeNodeId: fwNode.id,
      knowledgeNodeName: fwNode.name,
      type: "code-fix",
      sourceFile: sample.relPath,
      prompt: `查看「${sample.relPath}」中的延时/主循环代码：如果在中断服务函数 (ISR) 中误调用阻塞式 HAL_Delay()，为什么会导致整个系统卡死？应如何避免？`,
      contextSnippet: `// 来源文件：${sample.relPath}\n${snippet}`,
      expectedPattern: "(SysTick|优先级|抢占|阻塞|标志位|状态机|定时|RTOS)",
      hint: "HAL_Delay 依赖 SysTick 中断递增 uwTick；若当前 ISR 优先级高于或等于 SysTick，SysTick 无法抢占导致死等。ISR 中应只置标志位。",
      manualRef: `工程源码 · ${sample.relPath}`,
      status: "pending",
    });
  } else {
    const fallbackFile = samples[0]?.relPath ?? "main.c";
    drills.push({
      id: `drill-${pid}-fix`,
      projectId: pid,
      knowledgeNodeId: fwNode.id,
      knowledgeNodeName: fwNode.name,
      type: "code-fix",
      sourceFile: fallbackFile,
      prompt: `在「${fallbackFile}」的嵌入式中断与主循环共享全局标志变量时，如果未加 volatile 修饰且开启 -O2 优化，会出现什么现象？如何修复？`,
      contextSnippet: `// 来源文件：${fallbackFile}\nuint8_t rx_done = 0;\nwhile (!rx_done) { /* 等待中断置位 */ }`,
      expectedPattern: "(volatile|优化|寄存器|缓存|死循环|不重新读取)",
      hint: "编译器在 -O2 下可能把 rx_done 缓存在寄存器中不再从内存重读，必须加 volatile 修饰。",
      manualRef: `工程源码 · ${fallbackFile}`,
      status: "pending",
    });
  }

  // ---------- 3. 参数计算（param-calc） ----------
  const timerHit = findSampleByRegex(samples, /(Prescaler\s*=\s*\d+|Period\s*=\s*\d+)/);
  const timerCfg = keyParams?.timerConfigs?.[0];
  const pscArrMatch = timerCfg?.match(/PSC=(\d+),\s*ARR=(\d+)/);
  if (pscArrMatch) {
    const psc = Math.max(0, Number(pscArrMatch[1]) || 0);
    const arr = Math.max(0, Number(pscArrMatch[2]) || 0);
    const clkMHz = safePositiveNumber(
      Number((keyParams?.clockMHz ?? "72").match(/\d+/)?.[0]),
      72
    );
    const freqHz = Math.round((clkMHz * 1_000_000) / ((psc + 1) * (arr + 1)));
    const periodMs = Number((1000 / Math.max(1, freqHz)).toFixed(2));
    const srcFile = timerHit?.sample.relPath ?? samples[0]?.relPath ?? "tim.c";
    const snippet = timerHit
      ? extractSnippetAround(timerHit.sample.content, timerHit.match.index, 6)
      : `TIM_Clock = ${clkMHz} MHz\nInit.Prescaler = ${psc};\nInit.Period = ${arr};`;
    drills.push({
      id: `drill-${pid}-calc`,
      projectId: pid,
      knowledgeNodeId: fwNode.id,
      knowledgeNodeName: fwNode.name,
      type: "param-calc",
      sourceFile: srcFile,
      prompt: `根据「${srcFile}」中的真实定时器配置（主频按 ${clkMHz} MHz，PSC=${psc}，ARR=${arr}），计算该定时器的更新中断频率（Hz）或周期（ms）。`,
      contextSnippet: `// 来源文件：${srcFile}\n// 公式：f_out = f_clk / ((PSC + 1) * (ARR + 1))\n${snippet}`,
      expectedPattern: `(${freqHz}|${periodMs}|${Math.round(periodMs)}\\s*ms|${(freqHz / 1000).toFixed(1)}\\s*kHz)`,
      hint: `代入公式：${clkMHz}MHz / ((${psc}+1) × (${arr}+1)) = ${freqHz} Hz（周期约 ${periodMs} ms）。`,
      manualRef: `工程源码 · ${srcFile}`,
      status: "pending",
    });
  } else {
    const baudHit = findSampleByRegex(samples, /(BaudRate|baud_rate)\s*=\s*\d+/);
    const srcFile = baudHit?.sample.relPath ?? samples[0]?.relPath ?? "usart.c";
    const bytesPerSec = Math.round(baud / 10);
    const bitUs = Number((1_000_000 / baud).toFixed(2));
    drills.push({
      id: `drill-${pid}-calc`,
      projectId: pid,
      knowledgeNodeId: protoNode.id,
      knowledgeNodeName: protoNode.name,
      type: "param-calc",
      sourceFile: srcFile,
      prompt: `结合「${srcFile}」中配置的串口参数（${baud} bps，8N1 格式：1 起始位 + 8 数据位 + 1 停止位），计算每秒理论最大吞吐字节数（B/s）或单个 bit 持续时间（μs）。`,
      contextSnippet: `// 来源文件：${srcFile}\nBaudRate = ${baud} bps\nFrame = 8N1 (10 bits / byte)`,
      expectedPattern: `(${bytesPerSec}|${Math.round(bytesPerSec / 1000)}k|${bitUs}|${Math.round(bitUs)}\\s*us)`,
      hint: `8N1 每字节占 10 bit：最大速率 = ${baud} / 10 = ${bytesPerSec} B/s，单 bit 宽度 = 10^6 / ${baud} ≈ ${bitUs} μs。`,
      manualRef: `工程源码 · ${srcFile}`,
      status: "pending",
    });
  }

  // ---------- 4. 波形/时序判读（waveform-timing） ----------
  const hasI2C = project.profile.peripherals.some((p) => p.toUpperCase().includes("I2C"));
  const hasSPI = project.profile.peripherals.some((p) => p.toUpperCase().includes("SPI"));
  const busFile =
    findSampleByRegex(samples, /(I2C|SPI|USART|UART|TIM)/i)?.sample.relPath ??
    samples[0]?.relPath ??
    "main.c";

  if (hasI2C) {
    drills.push({
      id: `drill-${pid}-wave`,
      projectId: pid,
      knowledgeNodeId: protoNode.id,
      knowledgeNodeName: protoNode.name,
      type: "waveform-timing",
      sourceFile: busFile,
      prompt: `观察工程「${busFile}」对应 I2C 总线逻辑分析仪捕获波形：第 9 个 SCL 高电平期间 SDA 保持高电平（未拉低），这代表什么总线状态（ACK 还是 NACK）？最常见排查方向是什么？`,
      contextSnippet:
        `// 来源外设：I2C（${busFile}）\n` +
        `SCL: __|‾|_|‾|_|‾|_|‾|_|‾|_|‾|_|‾|_|‾|_|‾|__\n` +
        `SDA: ‾\\__[A6..A0 + W]________________|‾‾‾|__\n` +
        `        ^START                        ^第9脉冲 SDA=高`,
      expectedPattern: "(NACK|无应答|不应答).*(地址|上拉|供电|从机|接线|7位|8位)?",
      hint: "I2C 协议规定第 9 个时钟期间由接收方拉低 SDA 表示 ACK，保持高电平表示 NACK（多因从机地址未左移/错误、未供电或虚焊）。",
      manualRef: `时序判读 · ${busFile}`,
      status: "pending",
    });
  } else if (hasSPI) {
    drills.push({
      id: `drill-${pid}-wave`,
      projectId: pid,
      knowledgeNodeId: protoNode.id,
      knowledgeNodeName: protoNode.name,
      type: "waveform-timing",
      sourceFile: busFile,
      prompt: `观察工程「${busFile}」对应 SPI 时序图：空闲时 SCK 为低电平（CPOL=0），数据在 SCK 第一个上升沿采样（CPHA=0），这对应 SPI Mode 几？若从机要求 Mode 3 而主机配错，会出现什么现象？`,
      contextSnippet:
        `// 来源外设：SPI（${busFile}）\n` +
        `CS  : ‾‾\\______________________________/‾‾\n` +
        `SCK : ____|‾|_|‾|_|‾|_|‾|_|‾|_|‾|_|‾|_|‾|__\n` +
        `MOSI: ====[D7][D6][D5][D4][D3][D2][D1][D0]=`,
      expectedPattern: "(Mode\\s*0|模式\\s*0|0).*(错位|乱码|采样|边沿|移位)?",
      hint: "CPOL=0 且 CPHA=0 为 SPI Mode 0；CPOL/CPHA 不匹配会导致采样边沿错半拍，读回数据错位或全 0xFF。",
      manualRef: `时序判读 · ${busFile}`,
      status: "pending",
    });
  } else {
    const bitUs = Number((1_000_000 / baud).toFixed(1));
    drills.push({
      id: `drill-${pid}-wave`,
      projectId: pid,
      knowledgeNodeId: protoNode.id,
      knowledgeNodeName: protoNode.name,
      type: "waveform-timing",
      sourceFile: busFile,
      prompt: `观察「${busFile}」串口 TX 引脚逻辑分析仪波形（${baud} bps，8N1，LSB 先行）：空闲高电平后出现 1 个低电平起始位（宽约 ${bitUs} μs），随后 8 个数据位为 1-0-1-0-0-0-1-0（从左到右为 D0→D7），该字节的十六进制值是多少？`,
      contextSnippet:
        `// 来源外设：UART @ ${baud} bps（${busFile}）\n` +
        `TX: ‾‾‾|___|‾‾‾|___|‾‾‾|___|___|___|‾‾‾|___|‾‾‾\n` +
        `    IDLE S   D0  D1  D2  D3  D4  D5  D6  D7  STOP\n` +
        `         0   1   0   1   0   0   0   1   0    1`,
      expectedPattern: "(0x45|45H|69|'E'|01000101)",
      hint: "UART 为 LSB（低位）先发：D7..D0 = 0100 0101₂ = 0x45（ASCII 字符 'E'）。",
      manualRef: `时序判读 · ${busFile}`,
      status: "pending",
    });
  }

  return drills;
}

/**
 * 为知识库每条文档自动联动生成 1 道机器判卷攻坚题（答对生成/更新 FSRS 卡片）
 */
export function buildLinkedDrillForKnowledgeDoc(doc: KnowledgeDoc): {
  prompt: string;
  contextSnippet: string;
  expectedPattern: string;
  hint: string;
  nodeId: string;
  nodeName: string;
  category: KnowledgeNode["category"];
} {
  const combined = `${doc.title} ${doc.tags.join(" ")} ${doc.peripheral ?? ""}`.toUpperCase();

  if (combined.includes("DMA")) {
    return {
      prompt: `结合「${doc.title}」，在使用 DMA 传输外设数据时，为什么必须在传输完成中断/回调（或 IDLE 中断）中同步缓冲区指针与缓存一致性，而不能盲目覆盖正在传输的缓冲区？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(并发|覆盖|指针|回绕|双缓冲|缓存|一致性|标志|中断|回调|DMA)",
      hint: "DMA 与 CPU 并行访问内存，必须通过传输完成/半传输/IDLE 回调或双缓冲/缓存同步避免读写冲突与数据覆盖。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: `DMA 中断与缓冲区同步（${doc.peripheral ?? "DMA"}）`,
      category: "固件开发",
    };
  }
  if (combined.includes("I2C")) {
    return {
      prompt: `结合「${doc.title}」，I2C 总线为什么必须接上拉电阻？若从机异常拉低 SDA 导致总线锁死，如何恢复？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(开漏|上拉|高电平)|(9|九|SCL|脉冲|STOP|复位)",
      hint: "I2C 为开漏输出需要上拉产生高电平；锁死时发送 9 个 SCL 脉冲加 STOP 释放总线。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "I2C 总线电气特性与死锁恢复",
      category: "通信协议",
    };
  }
  if (combined.includes("SPI")) {
    return {
      prompt: `结合「${doc.title}」，SPI 通信配置中 CPOL 与 CPHA 分别控制什么？如果主从机模式不一致会出现什么现象？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(极性|空闲|时钟|相位|边沿|采样|错位|乱码)",
      hint: "CPOL 控制空闲时钟极性，CPHA 控制第几个时钟边沿采样；不匹配会导致数据错位或乱码。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "SPI 时序模式（CPOL/CPHA）",
      category: "通信协议",
    };
  }
  if (combined.includes("UART") || combined.includes("USART") || combined.includes("串口")) {
    return {
      prompt: `结合「${doc.title}」，高速串口通信出现丢字节（Overrun）时，从中断/FIFO/DMA 三个维度写出至少 1 个根治措施。`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(DMA|FIFO|环形|缓冲|优先级|波特率|IDLE|流控)",
      hint: "启用硬件 FIFO / DMA 环形缓冲配合 IDLE 中断，或提高接收中断优先级并减少 ISR 耗时。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "UART/USART 高速防丢帧机制",
      category: "通信协议",
    };
  }
  if (combined.includes("ROS") || combined.includes("TF2")) {
    return {
      prompt: `结合「${doc.title}」，ROS 2 TF2 报 Extrapolation Error 时，最核心的两个排查方向是什么？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(时间戳|同步|延迟|frame|坐标|静态变换|view_frames)",
      hint: "重点排查传感器与里程计时间戳同步/延迟，以及 base_link 到传感器 frame 的坐标树连通性。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "ROS 2 TF2 坐标树与时间同步",
      category: "ROS/导航",
    };
  }
  if (combined.includes("FREERTOS") || combined.includes("RT-THREAD") || combined.includes("RTOS")) {
    return {
      prompt: `结合「${doc.title}」，在 RTOS 中断服务函数（ISR）里向任务发送数据或通知时，为什么必须调用带 FromISR 后缀（或非阻塞）的 API？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(阻塞|挂起|上下文|切换|延迟|非阻塞|死锁|FromISR)",
      hint: "中断上下文不能挂起阻塞，FromISR API 不会阻塞而是通过标志位在退出中断时触发安全调度。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "RTOS 中断安全与任务通信",
      category: "固件开发",
    };
  }
  if (combined.includes("GURU") || combined.includes("FAULT") || combined.includes("CMSIS") || combined.includes("NVIC")) {
    return {
      prompt: `结合「${doc.title}」，当 MCU 发生 HardFault / Guru Meditation 崩溃时，如何通过故障寄存器或 Backtrace 快速定位到具体出错的源码行？`,
      contextSnippet: `出处：${doc.chapter}\n来源：${doc.sourceRepo ?? doc.license}`,
      expectedPattern: "(CFSR|BFAR|PC|LR|Backtrace|addr2line|ELF|栈帧|空指针)",
      hint: "读取 CFSR/BFAR/PC 或 ESP32 Backtrace 地址，配合带调试符号的 ELF 文件用 addr2line 解码源码行。",
      nodeId: `kn-kb-${doc.id}`,
      nodeName: "MCU 异常寄存器与崩溃定位",
      category: "调试方法",
    };
  }
  return {
    prompt: `结合「${doc.title}」（${doc.chapter}），请总结本节最关键的 1 个工程配置要点或常见排查注意事项。`,
    contextSnippet: `出处：${doc.chapter}\n标签：${doc.tags.slice(0, 5).join(" / ")}`,
    expectedPattern: ".{6,}",
    hint: `回顾正文中的核心参数、接口约束或错误排查要点（不少于 6 个字符即可判定理解）。`,
    nodeId: `kn-kb-${doc.id}`,
    nodeName: doc.title.slice(0, 22),
    category: "调试方法",
  };
}

/**
 * 错题联动攻坚：刷题错的知识点，若用户已导入的工程包含相关源码，
 * 自动生成一道基于其真实代码的机器判卷攻坚题（标注来源文件与关联错题）。
 */
export function generateCodeDrillForWrongQuestion(
  question: ExamQuestion,
  projects: Project[],
  activeProjectId: string
): DrillExercise | null {
  if (projects.length === 0) return null;

  const orderedProjects = [
    ...projects.filter((p) => p.id === activeProjectId),
    ...projects.filter((p) => p.id !== activeProjectId),
  ];

  const qText = `${question.knowledgeTag} ${question.chapterName} ${question.stem} ${question.tags.join(" ")}`.toLowerCase();

  interface TopicCodeRule {
    topicRe: RegExp;
    codeRe: RegExp;
    drillType: DrillType;
    build: (sample: ProjectSourceSample, snippet: string, project: Project) => {
      prompt: string;
      expectedPattern: string;
      hint: string;
    };
  }

  const rules: TopicCodeRule[] = [
    {
      topicRe: /dma|环形|双缓冲|cache|总线/,
      codeRe: /(DMA_CIRCULAR|HAL_UART_Receive_DMA|__HAL_DMA_GET_COUNTER|DMA1_Channel|DMA2_Stream|gdma|dma_)/i,
      drillType: "code-fix",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】你刚在「${question.knowledgeTag}」答错了一道考题。系统检测到工程「${project.name}」的「${sample.relPath}」中使用了 DMA：请结合这段真实源码说明如何避免环形缓冲回绕越界或读写并发覆盖？`,
        expectedPattern: "(回绕|环形|两段|双缓冲|volatile|临界区|CNDTR|IDLE|缓存|Clean|Invalidate|标志)",
        hint: "结合刚做错的 DMA 考点检查：1) 剩余计数 CNDTR 换算写指针与回绕拆分拷贝；2) 传输完成/半传输/IDLE 回调与缓冲区保护。",
      }),
    },
    {
      topicRe: /uart|usart|串口|rs-?485|波特率|流控/,
      codeRe: /(HAL_UART_|USART\d|uart_param_config|Serial\.begin|BaudRate|printf|ESP_LOG)/i,
      drillType: "predict-serial",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】针对刚答错的「${question.knowledgeTag}」，结合工程「${project.name}」文件「${sample.relPath}」中的真实串口配置代码：若出现数据截断、ORE 溢出或乱码，应优先核查哪 2 个参数或标志位？`,
        expectedPattern: "(波特率|时钟|8N1|DMA|IDLE|ORE|TC|TXE|流控|RTS|CTS|环形|FIFO)",
        hint: "核对波特率与系统时钟一致性、半双工切方向等 TC 标志，以及高速接收开启 DMA/FIFO 防 ORE 溢出。",
      }),
    },
    {
      topicRe: /i2c|死锁|上拉|仲裁/,
      codeRe: /(HAL_I2C_|I2C_Init|i2c_master|Wire\.begin|i2c_param_config)/i,
      drillType: "code-fix",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】你在「${question.knowledgeTag}」答错了一题。检测到工程「${project.name}」的「${sample.relPath}」包含 I2C 驱动代码：如果从机在通信中断电/复位拉死 SDA，请写出在这段代码初始化前需补充的 Bus Clear 恢复逻辑。`,
        expectedPattern: "(9|九).*(SCL|时钟|脉冲)|(STOP|停止|GPIO|开漏|上拉|超时)",
        hint: "切 GPIO 开漏发最多 9 个 SCL 脉冲释放 SDA，再发送 STOP 条件，同时核查外部上拉阻值与超时保护。",
      }),
    },
    {
      topicRe: /spi|cpol|cpha|qspi/,
      codeRe: /(HAL_SPI_|SPI_Init|spi_bus_initialize|SPI\.begin)/i,
      drillType: "waveform-timing",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】你在「${question.knowledgeTag}」答错了一题。结合工程「${project.name}」的「${sample.relPath}」真实 SPI 代码，说明读取从机数据时为何必须发送 Dummy 字节，以及 CPOL/CPHA 配错会出现什么现象？`,
        expectedPattern: "(时钟|SCK|移位|Dummy|错位|乱码|采样|边沿|全双工)",
        hint: "SPI 为全双工同步移位，主机必须发占位字节产生 SCK；CPOL/CPHA 不匹配会导致采样沿错半拍读回乱码或 0xFF。",
      }),
    },
    {
      topicRe: /定时器|pwm|时钟|pll|输入捕获|编码器|psc|arr/,
      codeRe: /(TIM_Base|Prescaler|Period|HAL_TIM_|ledc_timer|TIM\d)/i,
      drillType: "param-calc",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】针对刚错的「${question.knowledgeTag}」，审阅工程「${project.name}」中「${sample.relPath}」的定时器代码：写出更新频率 f_out 与 PSC、ARR 的换算关系，并说明动态修改 CCR 调占空比时为何建议开启预装载（Preload）？`,
        expectedPattern: "(PSC\\s*\\+\\s*1|ARR\\s*\\+\\s*1|分频|重装).*(影子|预装|更新|毛刺|同步|UEV)?",
        hint: "f_out = f_clk / ((PSC+1)*(ARR+1))；开启预装载使新 CCR/ARR 在下一更新事件同步生效，避免周期中途产生异常脉冲。",
      }),
    },
    {
      topicRe: /rtos|freertos|调度|互斥|信号量|优先级|死锁|fromisr|内存池|栈/,
      codeRe: /(xTaskCreate|xQueue|xSemaphore|vTaskDelay|rt_thread|k_thread|FreeRTOS)/i,
      drillType: "code-fix",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】针对刚答错的「${question.knowledgeTag}」，结合工程「${project.name}」中「${sample.relPath}」的 RTOS 并发代码：若需要在中断服务程序中唤醒该任务或向队列发数据，API 调用与临界区/锁选择必须遵守什么红线？`,
        expectedPattern: "(FromISR|非阻塞|阻塞|portYIELD|互斥|Mutex|优先级继承|栈溢出|临界区)",
        hint: "ISR 内只能用 FromISR 非阻塞 API 并在需要时调用 portYIELD_FROM_ISR；共享资源互斥用带优先级继承的 Mutex 且严禁在 ISR 中使用 Mutex。",
      }),
    },
    {
      topicRe: /中断|nvic|exti|hardfault|cortex|压栈|看门狗|iwdg|wwdg|低功耗|gpio|volatile|指针|对齐/,
      codeRe: /(IRQHandler|HAL_NVIC_|EXTI|IWDG|WWDG|volatile|GPIO_Init|HAL_Delay|HardFault)/i,
      drillType: "code-fix",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】针对刚答错的「${question.knowledgeTag}」，审查工程「${project.name}」的「${sample.relPath}」源码片段：请指出该片段在中断标志清除、volatile 可见性、优先级抢占或防阻塞方面最需要把守的一条工程约束。`,
        expectedPattern: "(volatile|标志|清除|优先级|SysTick|阻塞|快进快出|临界区|喂狗|复位|时钟)",
        hint: "检查中断退出前清除挂起标志、共享变量加 volatile、ISR 内禁止调用阻塞延时或耗时打印。",
      }),
    },
    {
      topicRe: /linux|驱动|设备树|dts|ros|tf2|dds|epoll|udev|进程|线程/,
      codeRe: /(rclcpp|rclpy|create_subscription|tf2|ioctl|epoll|module_init|compatible|ttyUSB|termios)/i,
      drillType: "code-fix",
      build: (sample, _snippet, project) => ({
        prompt: `【错题联动工程实战】针对刚答错的「${question.knowledgeTag}」，结合工程「${project.name}」的「${sample.relPath}」真实 Linux/ROS 代码，写出避免设备号漂移、时间戳错位或并发竞争的关键加固措施。`,
        expectedPattern: "(udev|QoS|Best Effort|时间戳|同步|spin_lock|copy_to_user|epoll|共享内存|兼容|compatible)",
        hint: "结合刚错考点检查 Linux/ROS 工程接口：udev 固定别名、QoS/TF2 时间戳同步、驱动原子上下文与用户态边界保护。",
      }),
    },
  ];

  for (const project of orderedProjects) {
    const samples = project.profile.sourceSamples ?? [];
    if (samples.length === 0) continue;

    for (const rule of rules) {
      if (!rule.topicRe.test(qText)) continue;
      const hit = findSampleByRegex(samples, rule.codeRe);
      if (!hit) continue;
      const snippet = extractSnippetAround(hit.sample.content, hit.match.index, 7);
      const spec = rule.build(hit.sample, snippet, project);
      return {
        id: `drill-wrong-${question.id}-${Date.now().toString(36)}`,
        projectId: project.id,
        knowledgeNodeId: question.knowledgeNodeId,
        knowledgeNodeName: question.knowledgeTag,
        type: rule.drillType,
        sourceFile: hit.sample.relPath,
        linkedQuestionId: question.id,
        prompt: spec.prompt,
        contextSnippet: `// 关联错题：${question.id}（${question.knowledgeTag}）\n// 工程真实源码：${hit.sample.relPath}\n${snippet}`,
        expectedPattern: spec.expectedPattern,
        hint: spec.hint,
        manualRef: `错题联动源码 · ${hit.sample.relPath}`,
        status: "pending",
      };
    }
  }

  return null;
}
