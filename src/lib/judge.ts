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
    regex: /\bHardFault(?:_Handler)?\b|\bHFSR\s*=|\bCFSR\s*=/i,
    suggestedKnowledgeIds: ["kn-hardfault", "kn-dma"],
    hint: "ARM Cortex-M 硬件错误，请核对 CFSR/BFAR 寄存器与 PC 源码行。",
  },
  {
    name: "Guru Meditation",
    regex: /Guru Meditation Error|\b(?:LoadProhibited|StoreProhibited|InstrFetchProhibited)\b/i,
    suggestedKnowledgeIds: ["kn-hardfault", "kn-stack"],
    hint: "ESP32 异常崩溃，请结合 EXCVADDR 与 Backtrace 地址解码源码行。",
  },
  {
    name: "Watchdog Reset",
    regex:
      /\b(?:IWDGRSTF|WWDGRSTF)\b|Task watchdog got triggered|\b(?:WDT|watchdog)\s*(?:reset|timeout|triggered|bark|bite|expired|fault|reboot)\b|(?:reset|triggered|reboot)\s+(?:by|due\s+to)\s+(?:WDT|watchdog)\b/i,
    suggestedKnowledgeIds: ["kn-nvic"],
    hint: "看门狗超时复位，检查死循环、阻塞延时或高优先级中断饿死。",
  },
  {
    name: "Assert Failed",
    regex: /\bassert(?:ion)?\s+failed\b|\bconfigASSERT\b|\babort\(\)/i,
    suggestedKnowledgeIds: ["kn-stack"],
    hint: "断言失败或主动 abort，检查前置参数约束与 RTOS 句柄有效性。",
  },
  {
    name: "Brownout / Power Dip",
    regex: /Brownout detector|\bBORRSTF\b|\bundervoltage\s*(?:reset|fault|detected|lockout)?\b/i,
    suggestedKnowledgeIds: ["kn-gpio"],
    hint: "电源跌落触发欠压复位，检查动力电源与逻辑电源隔离及退耦电容。",
  },
  {
    name: "Heap / Stack Corruption",
    regex: /\bheap\s+corruption\b|\bstack\s+overflow\b|Stack canary watchpoint/i,
    suggestedKnowledgeIds: ["kn-stack"],
    hint: "堆损坏或栈溢出，检查数组越界与任务栈水位线。",
  },
  {
    name: "I2C Bus Lock / HAL_BUSY",
    regex: /\bHAL_BUSY\b|\bI2C\b[^\n]{0,40}\b(?:timeout|NACK|lock(?:ed|up)?|busy)\b/i,
    suggestedKnowledgeIds: ["kn-i2c"],
    hint: "I2C 总线异常或死锁，检查上拉电阻与 9 个 SCL 脉冲 Bus Clear。",
  },
  {
    name: "Linux / ROS2 Fault",
    regex: /Segmentation fault|Kernel panic|Extrapolation Error|process has died/i,
    suggestedKnowledgeIds: ["kn-ros-tf", "kn-linux-uart"],
    hint: "上位机进程崩溃或 ROS 2 TF/节点异常，检查时间戳同步与指针越界。",
  },
  {
    name: "Build / Compiler Error",
    regex:
      /(?:^|\s)[^\s:]+\.(?:c|cpp|cc|h|hpp|s|rs|py|ino)(?::\d+(?::\d+)?|\(\d+\)):\s*(?:fatal\s+error|error)\b|\bfatal\s+error:\s|\bundefined reference to\b|\bld returned [1-9]\d* exit status\b|\bcompilation terminated\b/i,
    suggestedKnowledgeIds: ["kn-exam-se-c"],
    hint: "构建或编译阶段出现错误，即使日志附带 PASS 标志也不应判定通过，请先修复编译报错。",
  },
];

// 明确否定语句识别：避免 "no HardFault" / "0 errors" / "未发生崩溃" 被误判为 FAIL
const NEGATION_PREFIX_RE =
  /(?:\b(?:no|zero|without|not|none|0)\s+(?:[a-z0-9_-]+\s+){0,2}|(?:无|没有|未发生|未出现|未检测到|未触发|0\s*个?)\s*)$/i;

const ZERO_ERROR_LINE_RE =
  /\b(?:0\s+errors?|errors?\s*[:=]\s*0|no\s+(?:errors?|faults?|hardfaults?|crash(?:es)?|watchdog\s+reset))\b/i;

function isNegatedMatchOnLine(line: string, matchIndex: number): boolean {
  if (ZERO_ERROR_LINE_RE.test(line)) {
    // 若整行仅为汇总无错信息且无真实寄存器/文件行号报错
    if (!/\b(?:CFSR|HFSR|BFAR)\s*=/i.test(line) && !/\.(?:c|cpp|h|hpp|rs):\d+:\s*(?:fatal\s+)?error/i.test(line)) {
      return true;
    }
  }
  const before = line.slice(Math.max(0, matchIndex - 32), matchIndex);
  return NEGATION_PREFIX_RE.test(before);
}

function lineMatchesCrashRule(line: string, rule: CrashSignatureRule): boolean {
  const m = rule.regex.exec(line);
  if (!m) return false;
  if (isNegatedMatchOnLine(line, m.index)) return false;
  return true;
}

export function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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

export interface JudgeOptions {
  /** 默认 false（安全字面量匹配，避免 [VERIFY_PASS] 方括号被当作字符类）；需要正则通配时显式开启 */
  useRegex?: boolean;
}

export function judgeSerialLog(
  log: string,
  expectation: string,
  options: JudgeOptions = {}
): {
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

  const lines = trimmed.split(/\r?\n/);

  // 1. 优先逐行检查崩溃与构建错误签名（FAIL，且过滤明确否定句）
  for (const rule of CRASH_SIGNATURES) {
    const matchedLine = lines.find((line) => lineMatchesCrashRule(line, rule));
    if (matchedLine) {
      const registers = decodeCortexMRegisters(trimmed);
      const fileLine = extractFileLine(matchedLine) ?? extractFileLine(trimmed);
      const regDetail = registers?.CFSR_BITS ? ` [${registers.CFSR_BITS}]` : "";
      const locDetail = fileLine ? `，定位至 ${fileLine}` : "";
      return {
        evidence: {
          verdict: "FAIL",
          signature: rule.name,
          fileLine,
          registers,
          summary: `命中错误/崩溃签名「${rule.name}」${regDetail}${locDetail}。${rule.hint}`,
          rawExcerpt: summarizeLogForLLM(trimmed, 14),
        },
        suggestedKnowledgeIds: rule.suggestedKnowledgeIds,
      };
    }
  }

  // 2. 检查期望标志（PASS）：默认字面量匹配（转义全部正则元字符），显式开启 useRegex 时才按正则解析
  const expectedText = expectation.trim();
  if (expectedText) {
    let matchedPass = false;
    if (options.useRegex) {
      try {
        matchedPass = new RegExp(expectedText, "i").test(trimmed);
      } catch {
        matchedPass = trimmed.toLowerCase().includes(expectedText.toLowerCase());
      }
    } else {
      const literalRe = new RegExp(escapeRegExp(expectedText), "i");
      matchedPass = literalRe.test(trimmed);
    }

    if (matchedPass) {
      return {
        evidence: {
          verdict: "PASS",
          summary: `串口输出命中验收期望「${expectedText}」（${options.useRegex ? "正则模式" : "字面量模式"}），且未检测到任何崩溃或构建错误签名。`,
          rawExcerpt: summarizeLogForLLM(trimmed, 10),
        },
        suggestedKnowledgeIds: [],
      };
    }
  }

  // 3. 均未命中（TIMEOUT）
  const verdict: JudgeVerdict = "TIMEOUT";
  return {
    evidence: {
      verdict,
      summary: `未命中崩溃签名，但日志未出现期望标志「${expectedText || "(未设置)"}」，判定为 TIMEOUT。`,
      rawExcerpt: summarizeLogForLLM(trimmed, 12),
    },
    suggestedKnowledgeIds: [],
  };
}
