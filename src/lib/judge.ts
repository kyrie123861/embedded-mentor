/**
 * 机器判卷与崩溃证据解码引擎
 * 借鉴来源：
 * - platformio.mcp (MIT): pio_flash_and_verify 的 PASS / FAIL / TIMEOUT 判定状态机与默认崩溃签名库
 * - embedded-debugger-mcp (MIT): Cortex-M CFSR / HFSR / BFAR 故障寄存器结构化证据包
 */
import type { FaultEvidence, JudgeVerdict } from "@/types/models";

interface CrashSignatureRule {
  name: string;
  regex: RegExp;
  suggestedKnowledgeIds: string[];
  hint: string;
}

export const CRASH_SIGNATURES: CrashSignatureRule[] = [
  {
    name: "HardFault",
    regex: /HardFault(?:_Handler)?|HFSR=|CFSR=/i,
    suggestedKnowledgeIds: ["kn-hardfault", "kn-dma"],
    hint: "ARM Cortex-M 硬件错误，请核对 CFSR/BFAR 寄存器与 PC 源码行。",
  },
  {
    name: "Guru Meditation",
    regex: /Guru Meditation Error|LoadProhibited|StoreProhibited|InstrFetchProhibited/i,
    suggestedKnowledgeIds: ["kn-hardfault", "kn-stack"],
    hint: "ESP32 异常崩溃，请结合 EXCVADDR 与 Backtrace 地址解码源码行。",
  },
  {
    name: "Watchdog Reset",
    regex: /watchdog|IWDGRSTF|Task watchdog got triggered|WDT reset/i,
    suggestedKnowledgeIds: ["kn-nvic"],
    hint: "看门狗超时复位，检查死循环、阻塞延时或高优先级中断饿死。",
  },
  {
    name: "Assert Failed",
    regex: /assert(?:ion)? failed|configASSERT|abort\(\)/i,
    suggestedKnowledgeIds: ["kn-stack"],
    hint: "断言失败或主动 abort，检查前置参数约束与 RTOS 句柄有效性。",
  },
  {
    name: "Brownout / Power Dip",
    regex: /Brownout detector|BORRSTF|undervoltage/i,
    suggestedKnowledgeIds: ["kn-gpio"],
    hint: "电源跌落触发欠压复位，检查动力电源与逻辑电源隔离及退耦电容。",
  },
  {
    name: "Heap / Stack Corruption",
    regex: /heap corruption|stack overflow|Stack canary watchpoint/i,
    suggestedKnowledgeIds: ["kn-stack"],
    hint: "堆损坏或栈溢出，检查数组越界与任务栈水位线。",
  },
  {
    name: "I2C Bus Lock / HAL_BUSY",
    regex: /HAL_BUSY|I2C.*timeout|I2C.*NACK/i,
    suggestedKnowledgeIds: ["kn-i2c"],
    hint: "I2C 总线异常或死锁，检查上拉电阻与 9 个 SCL 脉冲 Bus Clear。",
  },
  {
    name: "Linux / ROS2 Fault",
    regex: /Segmentation fault|Kernel panic|Extrapolation Error|process has died/i,
    suggestedKnowledgeIds: ["kn-ros-tf", "kn-linux-uart"],
    hint: "上位机进程崩溃或 ROS 2 TF/节点异常，检查时间戳同步与指针越界。",
  },
];

export function decodeCortexMRegisters(log: string): Record<string, string> | undefined {
  const regs: Record<string, string> = {};
  const patterns: Array<[string, RegExp]> = [
    ["CFSR", /CFSR\s*=\s*(0x[0-9a-fA-F]+)/i],
    ["HFSR", /HFSR\s*=\s*(0x[0-9a-fA-F]+)/i],
    ["BFAR", /BFAR\s*=\s*(0x[0-9a-fA-F]+)/i],
    ["MMFAR", /MMFAR\s*=\s*(0x[0-9a-fA-F]+)/i],
    ["PC", /\bPC\s*=\s*(0x[0-9a-fA-F]+)/i],
    ["LR", /\bLR\s*=\s*(0x[0-9a-fA-F]+)/i],
  ];

  for (const [key, re] of patterns) {
    const m = log.match(re);
    if (m) regs[key] = m[1];
  }

  if (regs.CFSR) {
    const val = parseInt(regs.CFSR, 16);
    const flags: string[] = [];
    if (val & (1 << 15)) flags.push("BFARVALID");
    if (val & (1 << 9)) flags.push("PRECISERR");
    if (val & (1 << 10)) flags.push("IMPRECISERR");
    if (val & (1 << 25)) flags.push("DIVBYZERO");
    if (val & (1 << 24)) flags.push("UNALIGNED");
    if (val & (1 << 16)) flags.push("UNDEFINSTR");
    if (flags.length > 0) {
      regs["CFSR_BITS"] = flags.join(" | ");
    }
  }

  return Object.keys(regs).length > 0 ? regs : undefined;
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  col: number;
  severity: "error" | "warning";
  message: string;
  raw: string;
}

/**
 * 解析 GCC / Clang / arm-none-eabi-gcc / Keil / PlatformIO / Rust 编译器错误行，支持点击跳转到编辑器文件:行
 */
export function parseCompilerDiagnostics(output: string): CompilerDiagnostic[] {
  const results: CompilerDiagnostic[] = [];
  const lines = output.split(/\r?\n/);
  const gccRe =
    /^(.+?\.(?:c|cpp|cc|h|hpp|s|rs|py|ino)):(\d+)(?::(\d+))?:\s*(fatal error|error|warning):\s*(.+)$/i;
  const keilRe =
    /^(.+?\.(?:c|cpp|h|hpp))\((\d+)\):\s*(error|warning)\s*#?\d*:\s*(.+)$/i;

  for (const raw of lines) {
    const trimmed = raw.trim();
    const m1 = trimmed.match(gccRe);
    if (m1) {
      results.push({
        file: m1[1].trim(),
        line: parseInt(m1[2], 10),
        col: m1[3] ? parseInt(m1[3], 10) : 1,
        severity: m1[4].toLowerCase().includes("error") ? "error" : "warning",
        message: m1[5].trim(),
        raw: trimmed,
      });
      continue;
    }
    const m2 = trimmed.match(keilRe);
    if (m2) {
      results.push({
        file: m2[1].trim(),
        line: parseInt(m2[2], 10),
        col: 1,
        severity: m2[3].toLowerCase() === "error" ? "error" : "warning",
        message: m2[4].trim(),
        raw: trimmed,
      });
    }
  }
  return results;
}

export function extractFileLine(log: string): string | undefined {
  const match = log.match(/([A-Za-z0-9_./\\-]+\.(?:c|cpp|h|hpp|rs|py):[0-9]+(?::[0-9]+)?)/);
  return match ? match[1] : undefined;
}

export function summarizeLogForLLM(log: string, maxLines = 24): string {
  const lines = log.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= maxLines) return lines.join("\n");
  const head = lines.slice(0, 6);
  const tail = lines.slice(-16);
  return [...head, `... [已省略 ${lines.length - 22} 行正常日志以控制 Token] ...`, ...tail].join("\n");
}

export function judgeSerialLog(log: string, expectation: string): {
  evidence: FaultEvidence;
  suggestedKnowledgeIds: string[];
} {
  const trimmed = log.trim();
  if (!trimmed) {
    return {
      evidence: {
        verdict: "TIMEOUT",
        summary: "在超时窗口内未捕获到任何串口/上位机日志输出，请检查串口号、波特率或供电。",
        rawExcerpt: "",
      },
      suggestedKnowledgeIds: ["kn-linux-uart"],
    };
  }

  // 1. 优先检查崩溃签名（FAIL）
  for (const rule of CRASH_SIGNATURES) {
    if (rule.regex.test(trimmed)) {
      const registers = decodeCortexMRegisters(trimmed);
      const fileLine = extractFileLine(trimmed);
      const regDetail = registers?.CFSR_BITS ? ` [${registers.CFSR_BITS}]` : "";
      const locDetail = fileLine ? `，定位至 ${fileLine}` : "";
      return {
        evidence: {
          verdict: "FAIL",
          signature: rule.name,
          fileLine,
          registers,
          summary: `命中崩溃签名「${rule.name}」${regDetail}${locDetail}。${rule.hint}`,
          rawExcerpt: summarizeLogForLLM(trimmed, 14),
        },
        suggestedKnowledgeIds: rule.suggestedKnowledgeIds,
      };
    }
  }

  // 2. 检查期望标志（PASS）
  if (expectation.trim()) {
    try {
      const expectRe = new RegExp(expectation.trim(), "i");
      if (expectRe.test(trimmed)) {
        return {
          evidence: {
            verdict: "PASS",
            summary: `串口输出命中验收期望「${expectation.trim()}」，且未检测到任何崩溃签名。`,
            rawExcerpt: summarizeLogForLLM(trimmed, 10),
          },
          suggestedKnowledgeIds: [],
        };
      }
    } catch {
      if (trimmed.includes(expectation.trim())) {
        return {
          evidence: {
            verdict: "PASS",
            summary: `串口输出包含验收关键词「${expectation.trim()}」，判定通过。`,
            rawExcerpt: summarizeLogForLLM(trimmed, 10),
          },
          suggestedKnowledgeIds: [],
        };
      }
    }
  }

  // 3. 均未命中（TIMEOUT）
  const verdict: JudgeVerdict = "TIMEOUT";
  return {
    evidence: {
      verdict,
      summary: `未命中崩溃签名，但日志未出现期望标志「${expectation || "(未设置)"}」，判定为 TIMEOUT。`,
      rawExcerpt: summarizeLogForLLM(trimmed, 12),
    },
    suggestedKnowledgeIds: [],
  };
}
