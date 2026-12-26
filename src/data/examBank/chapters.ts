/**
 * 嵌入式核心知识 8 大章节体系与标准知识点映射
 * 结构参考与开源合规声明见项目根目录 THIRD_PARTY_NOTICES.md。
 */
import type {
  CapabilityDimension,
  ExamAnswerLetter,
  ExamChapterMeta,
  ExamDifficulty,
  ExamQuestion,
} from "@/types/models";

export const EXAM_CHAPTERS: ExamChapterMeta[] = [
  {
    id: "ch1-arch",
    name: "第1章 计算机组成与体系结构",
    shortName: "计算机体系结构",
    description: "指令流水线、Cache 存储层次、总线仲裁、寻址与大小端、校验编码",
    syllabusWeight: "约 12%",
  },
  {
    id: "ch2-hardware",
    name: "第2章 嵌入式硬件与数字模拟电路",
    shortName: "硬件与模数电路",
    description: "组合与时序逻辑、ADC/DAC、电源 LDO/DC-DC、信号完整性与接口电平",
    syllabusWeight: "约 12%",
  },
  {
    id: "ch3-mcu",
    name: "第3章 ARM/MCU 架构与外设驱动",
    shortName: "MCU 与外设驱动",
    description: "Cortex-M 内核与异常压栈、NVIC、时钟树、定时器 PWM、DMA、看门狗、低功耗",
    syllabusWeight: "约 16%",
  },
  {
    id: "ch4-rtos",
    name: "第4章 嵌入式实时操作系统 (RTOS)",
    shortName: "实时操作系统",
    description: "实时调度算法、优先级反转、同步与 IPC、死锁防范、实时内存管理",
    syllabusWeight: "约 15%",
  },
  {
    id: "ch5-bus",
    name: "第5章 嵌入式总线与通信协议",
    shortName: "总线与通信协议",
    description: "UART/RS485、I2C、SPI、CAN、USB、TCP/IP 与物联网无线协议",
    syllabusWeight: "约 14%",
  },
  {
    id: "ch6-linux",
    name: "第6章 嵌入式 Linux 与设备驱动",
    shortName: "嵌入式 Linux",
    description: "Bootloader、设备树 DTS、字符设备驱动、中断上下半部、进程/IPC 与构建",
    syllabusWeight: "约 12%",
  },
  {
    id: "ch7-se",
    name: "第7章 嵌入式 C、软件工程与可靠性安全",
    shortName: "软件工程与可靠安全",
    description: "嵌入式 C 内存模型、MISRA-C、白盒/黑盒测试、可靠性安全与标准法规",
    syllabusWeight: "约 11%",
  },
  {
    id: "ch8-calc",
    name: "第8章 实时系统性能计算与综合应用",
    shortName: "性能计算与应用",
    description: "地址编址、定时器/波特率/ADC 换算、DMA 吞吐率、RMS 可调度性与可靠性计算",
    syllabusWeight: "约 8%",
  },
];

export interface ExamTopicSpec {
  nodeId: string;
  tag: string;
  dimension: CapabilityDimension["dimension"];
  tags: string[];
}

export const EXAM_TOPICS: Record<string, ExamTopicSpec> = {
  // 第1章 计算机组成
  arch_cpu: { nodeId: "kn-exam-arch-cpu", tag: "体系结构与指令流水线", dimension: "固件开发", tags: ["体系结构", "RISC", "流水线", "哈佛结构"] },
  arch_cache: { nodeId: "kn-exam-arch-cache", tag: "Cache 与存储层次", dimension: "固件开发", tags: ["Cache", "存储层次", "一致性", "MMU"] },
  arch_encode: { nodeId: "kn-exam-arch-encode", tag: "数据表示与检错纠错码", dimension: "电路基础", tags: ["补码", "大小端", "CRC", "海明码"] },
  arch_io: { nodeId: "kn-exam-arch-io", tag: "I/O 控制与总线仲裁", dimension: "电路基础", tags: ["中断", "DMA", "总线仲裁", "编址"] },

  // 第2章 硬件电路
  hw_digital: { nodeId: "kn-exam-hw-digital", tag: "数字逻辑与时序电路", dimension: "电路基础", tags: ["逻辑门", "触发器", "建立保持时间", "状态机"] },
  hw_analog: { nodeId: "kn-exam-hw-analog", tag: "ADC/DAC 与模拟信号调理", dimension: "电路基础", tags: ["ADC", "DAC", "采样定理", "运放", "滤波"] },
  hw_power: { nodeId: "kn-exam-hw-power", tag: "嵌入式电源与低功耗电路", dimension: "电路基础", tags: ["LDO", "DC-DC", "去耦电容", "ESD", "上拉电阻"] },
  hw_pcb: { nodeId: "kn-exam-hw-pcb", tag: "PCB 抗干扰与硬件接口电平", dimension: "电路基础", tags: ["PCB", "阻抗匹配", "地弹", "TTL", "CMOS"] },

  // 第3章 MCU 与外设
  mcu_core: { nodeId: "kn-exam-mcu-core", tag: "Cortex-M 内核与异常压栈", dimension: "固件开发", tags: ["Cortex-M", "HardFault", "CFSR", "SP", "异常"] },
  mcu_nvic: { nodeId: "kn-exam-mcu-nvic", tag: "NVIC 中断优先级与嵌套", dimension: "固件开发", tags: ["NVIC", "中断", "抢占优先级", "尾链", "EXTI"] },
  mcu_clock_tim: { nodeId: "kn-exam-mcu-tim", tag: "时钟树、定时器与 PWM", dimension: "固件开发", tags: ["PLL", "时钟树", "TIM", "PWM", "输入捕获"] },
  mcu_dma: { nodeId: "kn-exam-mcu-dma", tag: "DMA 传输与双缓冲机制", dimension: "固件开发", tags: ["DMA", "循环模式", "双缓冲", "IDLE", "外设"] },
  mcu_wdg_lp: { nodeId: "kn-exam-mcu-wdg", tag: "看门狗与低功耗唤醒", dimension: "固件开发", tags: ["IWDG", "WWDG", "低功耗", "Stop", "Standby"] },
  mcu_gpio_flash: { nodeId: "kn-exam-mcu-gpio", tag: "GPIO 模式与 Flash/EEPROM", dimension: "固件开发", tags: ["GPIO", "开漏", "推挽", "Flash", "EEPROM"] },

  // 第4章 RTOS
  rtos_sched: { nodeId: "kn-exam-rtos-sched", tag: "RTOS 任务调度与实时性", dimension: "固件开发", tags: ["RTOS", "FreeRTOS", "RMS", "EDF", "抢占调度"] },
  rtos_sync: { nodeId: "kn-exam-rtos-sync", tag: "信号量、互斥量与优先级反转", dimension: "固件开发", tags: ["互斥量", "信号量", "优先级反转", "优先级继承", "消息队列"] },
  rtos_deadlock: { nodeId: "kn-exam-rtos-deadlock", tag: "死锁防范与临界区管理", dimension: "调试方法", tags: ["死锁", "临界区", "FromISR", "栈溢出"] },
  rtos_mem: { nodeId: "kn-exam-rtos-mem", tag: "RTOS 内存管理与定时器", dimension: "固件开发", tags: ["内存池", "碎片", "软件定时器", "Tickless"] },

  // 第5章 总线与通信
  bus_uart: { nodeId: "kn-exam-bus-uart", tag: "UART / RS-232 / RS-485 串口通信", dimension: "通信协议", tags: ["UART", "USART", "RS485", "波特率", "流控"] },
  bus_i2c: { nodeId: "kn-exam-bus-i2c", tag: "I2C 总线仲裁与死锁恢复", dimension: "通信协议", tags: ["I2C", "ACK", "仲裁", "上拉", "BusClear"] },
  bus_spi: { nodeId: "kn-exam-bus-spi", tag: "SPI 四种模式与高速传输", dimension: "通信协议", tags: ["SPI", "CPOL", "CPHA", "全双工", "片选"] },
  bus_can: { nodeId: "kn-exam-bus-can", tag: "CAN 总线仲裁与错误处理", dimension: "通信协议", tags: ["CAN", "差分", "非破坏性仲裁", "位填充", "CRC"] },
  bus_net: { nodeId: "kn-exam-bus-net", tag: "USB / TCP-IP 与物联网无线协议", dimension: "通信协议", tags: ["USB", "TCP", "UDP", "MQTT", "Modbus", "BLE"] },

  // 第6章 嵌入式 Linux
  linux_boot: { nodeId: "kn-exam-linux-boot", tag: "Bootloader、内核启动与设备树", dimension: "Linux系统", tags: ["U-Boot", "设备树", "DTS", "rootfs", "交叉编译"] },
  linux_drv: { nodeId: "kn-exam-linux-drv", tag: "Linux 设备驱动与中断上下半部", dimension: "Linux系统", tags: ["字符设备", "ioctl", "tasklet", "workqueue", "mmap"] },
  linux_ipc: { nodeId: "kn-exam-linux-ipc", tag: "Linux 进程线程、IPC 与 I/O 复用", dimension: "Linux系统", tags: ["进程", "线程", "epoll", "共享内存", "udev"] },
  linux_ros: { nodeId: "kn-exam-linux-ros", tag: "机器人中间件与 ROS 2 实时通信", dimension: "ROS/导航", tags: ["ROS2", "DDS", "TF2", "QoS", "传感器同步"] },

  // 第7章 嵌入式软件工程、测试与安全
  se_c: { nodeId: "kn-exam-se-c", tag: "嵌入式 C 内存模型与关键字", dimension: "固件开发", tags: ["volatile", "const", "static", "内存对齐", "指针"] },
  se_test: { nodeId: "kn-exam-se-test", tag: "嵌入式测试、调试与覆盖率", dimension: "调试方法", tags: ["白盒测试", "黑盒测试", "JTAG", "SWD", "逻辑分析仪"] },
  se_eng: { nodeId: "kn-exam-se-eng", tag: "软件工程、MISRA 与可靠性安全", dimension: "调试方法", tags: ["MISRA-C", "可靠性", "MTBF", "安全启动", "著作权"] },

  // 第8章 实时计算与综合
  calc_mem_bus: { nodeId: "kn-exam-calc-mem", tag: "存储器编址与总线带宽计算", dimension: "电路基础", tags: ["地址线", "存储容量", "带宽", "Cache命中率"] },
  calc_periph: { nodeId: "kn-exam-calc-periph", tag: "定时器、波特率与 ADC 参数计算", dimension: "固件开发", tags: ["PSC", "ARR", "波特率", "ADC量化", "采样率"] },
  calc_rt: { nodeId: "kn-exam-calc-rt", tag: "实时可调度性与系统可靠性计算", dimension: "调试方法", tags: ["RMS", "CPU利用率", "串并联可靠性", "吞吐量"] },
};

export type CompactQuestionTuple = [
  topicKey: keyof typeof EXAM_TOPICS,
  difficulty: ExamDifficulty,
  stem: string,
  options: [string, string, string, string],
  answer: ExamAnswerLetter,
  explanation: string
];

const LETTERS: ExamAnswerLetter[] = ["A", "B", "C", "D"];

const PERM3: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextRand(state: number): number {
  // SplitMix32 风格高质量确定性伪随机步进
  let z = (state + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/**
 * 为整章题目生成去周期化且严格均衡的目标答案槽位序列：
 * - 以 12 题为大均衡袋（3A/3B/3C/3D）并引入章节随机偏移，杜绝“连续 4 题内排除前 3 题猜第 4 题”的漏洞；
 * - 袋内执行高质量确定性 Fisher-Yates 洗牌，尾数不足 12 题部分按章节偏移均衡补齐；
 * - 全库及各章 A/B/C/D 严格维持在 25%（±1% 内）。
 */
function buildChapterTargetSlots(chapterId: string, count: number): number[] {
  const slots: number[] = [];
  let seed = hashString(`slots:${chapterId}:${count}`);
  const chapterOffset = seed % 4;
  const bagSize = 12; // 每袋 3 个 A/B/C/D，打破 4 题周期排除法

  const fullBags = Math.floor(count / bagSize);
  for (let b = 0; b < fullBags; b++) {
    const bag = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3];
    for (let i = bag.length - 1; i > 0; i--) {
      seed = nextRand(seed);
      const j = seed % (i + 1);
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    slots.push(...bag);
  }

  const rem = count - slots.length;
  if (rem > 0) {
    const tail: number[] = [];
    for (let i = 0; i < rem; i++) {
      tail.push((chapterOffset + i) % 4);
    }
    for (let i = tail.length - 1; i > 0; i--) {
      seed = nextRand(seed);
      const j = seed % (i + 1);
      const tmp = tail[i];
      tail[i] = tail[j];
      tail[j] = tmp;
    }
    slots.push(...tail);
  }

  // 对整章再应用一次随机循环偏移（保持总频次完全不变，彻底打乱块边界位置）
  if (slots.length > 1) {
    seed = nextRand(seed);
    const shift = seed % slots.length;
    return [...slots.slice(shift), ...slots.slice(0, shift)];
  }
  return slots;
}

function assignOptionsToTargetSlot(
  id: string,
  targetAnsIdx: number,
  options: [string, string, string, string],
  answer: ExamAnswerLetter
): { options: [string, string, string, string]; answer: ExamAnswerLetter } {
  const origAnsIdx = LETTERS.indexOf(answer);
  const safeOrig = origAnsIdx >= 0 ? origAnsIdx : 0;
  const correctText = options[safeOrig];
  const distractors = options.filter((_, i) => i !== safeOrig);
  const dPerm = PERM3[nextRand(hashString(`${id}:dist`)) % PERM3.length];
  const shuffledDistractors = [
    distractors[dPerm[0]],
    distractors[dPerm[1]],
    distractors[dPerm[2]],
  ];

  const nextOptions: [string, string, string, string] = ["", "", "", ""];
  let di = 0;
  for (let slot = 0; slot < 4; slot++) {
    if (slot === targetAnsIdx) {
      nextOptions[slot] = correctText;
    } else {
      nextOptions[slot] = shuffledDistractors[di++];
    }
  }

  return {
    options: nextOptions,
    answer: LETTERS[targetAnsIdx],
  };
}

export function buildChapterQuestions(
  chapterId: string,
  chapterName: string,
  prefix: string,
  items: CompactQuestionTuple[]
): ExamQuestion[] {
  const targetSlots = buildChapterTargetSlots(chapterId, items.length);
  return items.map(([topicKey, difficulty, stem, options, answer, explanation], idx) => {
    const spec = EXAM_TOPICS[topicKey];
    const id = `${prefix}-${String(idx + 1).padStart(3, "0")}`;
    const balanced = assignOptionsToTargetSlot(id, targetSlots[idx], options, answer);
    return {
      id,
      chapterId,
      chapterName,
      stem,
      options: balanced.options,
      answer: balanced.answer,
      explanation,
      knowledgeTag: spec.tag,
      knowledgeNodeId: spec.nodeId,
      dimension: spec.dimension,
      difficulty,
      tags: [...spec.tags],
      source: "builtin",
      sourceLabel: "自建原创大纲题库",
    };
  });
}
