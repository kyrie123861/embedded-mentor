/**
 * 嵌入式刷题题库导入器（支持 JSON 与 Markdown 格式）
 * Markdown 题库格式参考 novadusk/EmbedHub 的轻量结构化写法，兼容常见中文自然排版。
 * 导入后的题目自动映射知识点 FSRS 节点与六维能力维度，与内置题库同等参与调度。
 */
import { EXAM_CHAPTERS, EXAM_TOPICS } from "@/data/examBank/chapters";
import type {
  CapabilityDimension,
  ExamAnswerLetter,
  ExamDifficulty,
  ExamQuestion,
} from "@/types/models";

export interface ExamImportResult {
  questions: ExamQuestion[];
  warnings: string[];
  format: "json" | "markdown";
}

const VALID_DIMENSIONS: CapabilityDimension["dimension"][] = [
  "电路基础",
  "固件开发",
  "通信协议",
  "Linux系统",
  "ROS/导航",
  "调试方法",
];

function inferDimension(text: string, explicit?: string): CapabilityDimension["dimension"] {
  if (explicit) {
    const exact = VALID_DIMENSIONS.find((d) => explicit.includes(d));
    if (exact) return exact;
  }
  const lower = text.toLowerCase();
  if (/ros|tf2|dds|slam|导航|雷达/.test(lower)) return "ROS/导航";
  if (/linux|u-boot|uboot|设备树|dts|epoll|udev|驱动|内核|rootfs/.test(lower)) return "Linux系统";
  if (/i2c|spi|uart|usart|can|rs485|rs232|usb|tcp|udp|mqtt|modbus|ble|lora|zigbee|协议|波特率/.test(lower))
    return "通信协议";
  if (/电路|adc|dac|运放|ldo|dc-dc|pcb|上拉|滤波|晶振|mos|电源|三态门|触发器|地址线|容量/.test(lower))
    return "电路基础";
  if (/测试|调试|覆盖率|misra|jtag|swd|示波器|逻辑分析仪|可靠性|mtbf|死锁|安全启动|著作权/.test(lower))
    return "调试方法";
  return "固件开发";
}

function normalizeDifficulty(raw?: string): ExamDifficulty {
  const s = (raw ?? "").toUpperCase().trim();
  if (s === "L1" || s === "1" || s.includes("基础") || s.includes("简单")) return "L1";
  if (s === "L3" || s === "3" || s.includes("进阶") || s.includes("较难")) return "L3";
  if (s === "L4" || s === "4" || s.includes("困难") || s.includes("综合")) return "L4";
  return "L2";
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

function normalizeAnswer(raw?: string): ExamAnswerLetter | null {
  if (!raw) return null;
  // 先剥离前缀标签（如 "Answer: B" / "正确答案：C" / "Ans = D"），避免 "Answer" 首字母 A 误触发
  const cleaned = raw
    .trim()
    .replace(/^(?:正确答案|标准答案|参考答案|答案|correct\s*answer|answer|ans|correct|选)\s*[:：=\-]?\s*/i, "")
    .trim()
    .toUpperCase();
  if (!cleaned) return null;
  // 优先匹配开头或独立词边界的 A/B/C/D
  const lead = cleaned.match(/^([ABCD])(?:$|\s|[.、:：)\],;，。])/);
  if (lead) return lead[1] as ExamAnswerLetter;
  const standalone = cleaned.match(/(?:^|[^A-Z])([ABCD])(?:[^A-Z]|$)/);
  return (standalone?.[1] as ExamAnswerLetter | undefined) ?? null;
}

function resolveKnowledgeNode(
  knowledgeTag: string,
  chapterName: string,
  stem: string,
  explicitDim?: string
): {
  nodeId: string;
  tag: string;
  dimension: CapabilityDimension["dimension"];
} {
  const cleanTag = knowledgeTag.trim();
  const searchPool = `${cleanTag} ${chapterName} ${stem}`.toLowerCase();

  // 优先匹配标准内置知识点节点，实现与内置题库/知识库/FSRS 卡片无缝合并
  const topicEntries = Object.values(EXAM_TOPICS);
  if (cleanTag) {
    const exactMatch = topicEntries.find(
      (t) =>
        t.tag.toLowerCase() === cleanTag.toLowerCase() ||
        t.tag.toLowerCase().includes(cleanTag.toLowerCase()) ||
        cleanTag.toLowerCase().includes(t.tag.toLowerCase())
    );
    if (exactMatch) {
      return {
        nodeId: exactMatch.nodeId,
        tag: exactMatch.tag,
        dimension: explicitDim ? inferDimension(searchPool, explicitDim) : exactMatch.dimension,
      };
    }
  }

  // 若用户自定义了新知识点标签，生成稳定的自定义 FSRS 节点 ID
  const finalTag = cleanTag || chapterName || "自定义导入知识点";
  let hash = 0;
  for (let i = 0; i < finalTag.length; i++) {
    hash = (Math.imul(31, hash) + finalTag.charCodeAt(i)) >>> 0;
  }
  return {
    nodeId: `kn-imp-${hash.toString(36)}`,
    tag: finalTag,
    dimension: inferDimension(searchPool, explicitDim),
  };
}

function resolveChapterId(chapterName: string): { chapterId: string; chapterName: string } {
  const clean = chapterName.trim();
  if (!clean) {
    return { chapterId: "custom-imported", chapterName: "用户导入题库" };
  }
  const matched = EXAM_CHAPTERS.find(
    (c) =>
      c.name === clean ||
      c.shortName === clean ||
      c.name.includes(clean) ||
      clean.includes(c.shortName)
  );
  if (matched) {
    return { chapterId: matched.id, chapterName: matched.name };
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (Math.imul(31, hash) + clean.charCodeAt(i)) >>> 0;
  }
  return { chapterId: `custom-${hash.toString(36)}`, chapterName: clean };
}

function stripOptionPrefix(text: string): string {
  return text.replace(/^\s*[-*]?\s*[A-Da-d]\s*[.、:：)]\s*/, "").trim();
}

/**
 * 解析 JSON 格式题库
 */
export function parseJsonQuestionBank(
  rawText: string,
  fileName = "custom-questions.json"
): ExamImportResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripBom(rawText));
  } catch (err) {
    throw new Error(`JSON 语法解析失败：${err instanceof Error ? err.message : String(err)}`);
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { questions?: unknown[] }).questions)
    ? (parsed as { questions: unknown[] }).questions
    : [];

  if (rawList.length === 0) {
    throw new Error("未在 JSON 中找到题目数组（顶层应为数组，或包含 questions 数组字段）。");
  }

  const questions: ExamQuestion[] = [];
  const seenStems = new Set<string>();
  const seenIds = new Set<string>();
  const baseTs = Date.now().toString(36);

  rawList.forEach((item, idx) => {
    if (!item || typeof item !== "object") {
      warnings.push(`第 ${idx + 1} 项不是合法对象，已跳过。`);
      return;
    }
    const obj = item as Record<string, unknown>;
    const stem = String(obj.stem ?? obj.question ?? obj.title ?? "").trim();
    if (!stem) {
      warnings.push(`第 ${idx + 1} 题缺少题干（stem/question），已跳过。`);
      return;
    }
    if (seenStems.has(stem)) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 18)}...」题干重复，已自动去重跳过。`);
      return;
    }

    let opts: string[] = [];
    if (Array.isArray(obj.options)) {
      opts = obj.options.map((o) => stripOptionPrefix(String(o ?? "")));
    } else if (obj.A || obj.a) {
      opts = [
        stripOptionPrefix(String(obj.A ?? obj.a ?? "")),
        stripOptionPrefix(String(obj.B ?? obj.b ?? "")),
        stripOptionPrefix(String(obj.C ?? obj.c ?? "")),
        stripOptionPrefix(String(obj.D ?? obj.d ?? "")),
      ];
    }
    if (opts.length !== 4 || opts.some((o) => !o)) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 16)}...」需要完整的 4 个选项，已跳过。`);
      return;
    }

    const answer = normalizeAnswer(String(obj.answer ?? obj.correct ?? ""));
    if (!answer) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 16)}...」答案必须是 A/B/C/D，已跳过。`);
      return;
    }

    let resolvedId = String(obj.id ?? `q-imp-json-${baseTs}-${idx + 1}`).trim();
    if (!resolvedId) {
      resolvedId = `q-imp-json-${baseTs}-${idx + 1}`;
    }
    if (seenIds.has(resolvedId)) {
      const renamed = `${resolvedId}-dup${idx + 1}`;
      warnings.push(`第 ${idx + 1} 题 ID「${resolvedId}」与前题重复，已自动重命名为「${renamed}」。`);
      resolvedId = renamed;
    }
    seenIds.add(resolvedId);
    seenStems.add(stem);

    const chapterRaw = String(obj.chapterName ?? obj.chapter ?? "用户导入题库");
    const chapter = resolveChapterId(chapterRaw);
    const knRaw = String(obj.knowledgeTag ?? obj.knowledge ?? obj.topic ?? "");
    const dimRaw = obj.dimension ? String(obj.dimension) : undefined;
    const resolvedKn = resolveKnowledgeNode(knRaw, chapter.chapterName, stem, dimRaw);
    const tags = Array.isArray(obj.tags)
      ? obj.tags.map((t) => String(t).trim()).filter(Boolean)
      : knRaw
      ? knRaw.split(/[,，、/\s]+/).filter(Boolean)
      : [resolvedKn.tag];

    questions.push({
      id: resolvedId,
      chapterId: chapter.chapterId,
      chapterName: chapter.chapterName,
      stem,
      options: [opts[0], opts[1], opts[2], opts[3]],
      answer,
      explanation: String(obj.explanation ?? obj.analysis ?? "暂无解析（用户导入题目）").trim(),
      knowledgeTag: resolvedKn.tag,
      knowledgeNodeId: resolvedKn.nodeId,
      dimension: resolvedKn.dimension,
      difficulty: normalizeDifficulty(obj.difficulty ? String(obj.difficulty) : undefined),
      tags: tags.length > 0 ? tags : [resolvedKn.tag],
      source: "imported-json",
      sourceLabel: `导入 JSON · ${fileName}`,
    });
  });

  return { questions, warnings, format: "json" };
}

/**
 * 解析 Markdown 格式题库（参考 novadusk/EmbedHub 结构，兼容多种中文 Markdown 习惯）
 *
 * 支持语法示例：
 * ## 第3章 ARM/MCU 架构与外设驱动
 *
 * ### 1. 题干文本...
 * - A. 选项 A
 * - B. 选项 B
 * - C. 选项 C
 * - D. 选项 D
 * > 答案：B
 * > 难度：L2
 * > 知识点：DMA 传输与双缓冲机制
 * > 维度：固件开发
 * > 标签：DMA, UART, 环形缓冲
 * > 解析：这里是详细解析说明...
 */
export function parseMarkdownQuestionBank(
  rawText: string,
  fileName = "custom-questions.md"
): ExamImportResult {
  const warnings: string[] = [];
  const lines = stripBom(rawText).replace(/\r\n/g, "\n").split("\n");

  let currentChapter = "用户导入题库";

  interface DraftBlock {
    chapter: string;
    stemLines: string[];
    options: Partial<Record<ExamAnswerLetter, string>>;
    answer?: string;
    explanationLines: string[];
    knowledgeTag?: string;
    dimension?: string;
    difficulty?: string;
    tags: string[];
    inExplanation: boolean;
  }

  const blocks: DraftBlock[] = [];
  let cur: DraftBlock | null = null;

  const flushCurrent = () => {
    if (cur && cur.stemLines.length > 0) {
      blocks.push(cur);
    }
    cur = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // 空行结束连续解析状态但保留当前块，遇到分隔线 --- 也切分
    if (!line) {
      continue;
    }
    if (/^---+$/.test(line)) {
      flushCurrent();
      continue;
    }

    // 一级或二级标题：章节切换（跳过一级文档大标题如果是“示例”等说明）
    const h2Match = line.match(/^##\s+(.+)$/);
    if (h2Match) {
      flushCurrent();
      currentChapter = h2Match[1].trim();
      continue;
    }
    if (/^#\s+/.test(line)) {
      continue;
    }

    // 三级标题或编号行开启新题目：### 1. 题干 / ### 题干 / 1. 题干 / Q1. 题干
    const h3Match: RegExpMatchArray | null = line.match(
      /^###\s+(?:(?:Q?\d+[.、:：)]\s*))?(.+)$/i
    );
    const activeBlock = cur as DraftBlock | null;
    const canStartNumbered =
      !activeBlock ||
      Object.keys(activeBlock.options).length >= 4 ||
      Boolean(activeBlock.answer);
    const numQMatch: RegExpMatchArray | null = canStartNumbered
      ? line.match(/^(?:Q?\d+)[.、:：)]\s+(.+)$/i)
      : null;

    if (h3Match || numQMatch) {
      flushCurrent();
      const stemFirst: string = (h3Match ? h3Match[1] : numQMatch![1]).trim();
      cur = {
        chapter: currentChapter,
        stemLines: [stemFirst],
        options: {},
        explanationLines: [],
        tags: [],
        inExplanation: false,
      };
      continue;
    }

    if (!cur) {
      continue;
    }

    // 选项行：- A. xxx / * B、xxx / C) xxx / D: xxx
    const optMatch = line.match(/^(?:[-*]\s+)?([ABCD])\s*[.、:：)]\s*(.+)$/i);
    if (optMatch && !cur.inExplanation) {
      const letter = optMatch[1].toUpperCase() as ExamAnswerLetter;
      cur.options[letter] = optMatch[2].trim();
      continue;
    }

    // 剥离引用符 `>` 与加粗 `**` 方便匹配元信息字段
    const metaLine = line.replace(/^>\s*/, "").replace(/\*\*/g, "").trim();

    const ansMatch = metaLine.match(/^(?:答案|正确答案|Answer)\s*[:：]\s*(.+)$/i);
    if (ansMatch) {
      cur.answer = ansMatch[1].trim();
      cur.inExplanation = false;
      continue;
    }

    const diffMatch = metaLine.match(/^(?:难度|Difficulty|Level)\s*[:：]\s*(.+)$/i);
    if (diffMatch) {
      cur.difficulty = diffMatch[1].trim();
      cur.inExplanation = false;
      continue;
    }

    const knMatch = metaLine.match(/^(?:知识点|考点|Knowledge|Topic)\s*[:：]\s*(.+)$/i);
    if (knMatch) {
      cur.knowledgeTag = knMatch[1].trim();
      cur.inExplanation = false;
      continue;
    }

    const dimMatch = metaLine.match(/^(?:维度|能力维度|Dimension)\s*[:：]\s*(.+)$/i);
    if (dimMatch) {
      cur.dimension = dimMatch[1].trim();
      cur.inExplanation = false;
      continue;
    }

    const tagMatch = metaLine.match(/^(?:标签|Tags?)\s*[:：]\s*(.+)$/i);
    if (tagMatch) {
      cur.tags = tagMatch[1]
        .split(/[,，、/\s#]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      cur.inExplanation = false;
      continue;
    }

    const expMatch = metaLine.match(/^(?:解析|答案解析|Explanation|Analysis)\s*[:：]\s*(.*)$/i);
    if (expMatch) {
      if (expMatch[1].trim()) {
        cur.explanationLines.push(expMatch[1].trim());
      }
      cur.inExplanation = true;
      continue;
    }

    // 多行续写：若尚未遇到选项，归入题干；若在解析中，归入解析
    if (cur.inExplanation) {
      cur.explanationLines.push(metaLine);
    } else if (Object.keys(cur.options).length === 0) {
      cur.stemLines.push(line);
    }
  }
  flushCurrent();

  if (blocks.length === 0) {
    throw new Error("未在 Markdown 中解析到任何题目，请检查是否符合「### 题干 + A/B/C/D 选项 + 答案：X」格式。");
  }

  const questions: ExamQuestion[] = [];
  const seenStems = new Set<string>();
  const baseTs = Date.now().toString(36);

  blocks.forEach((b, idx) => {
    const stem = b.stemLines.join("\n").trim();
    const a = b.options.A?.trim() ?? "";
    const optB = b.options.B?.trim() ?? "";
    const c = b.options.C?.trim() ?? "";
    const d = b.options.D?.trim() ?? "";
    const answer = normalizeAnswer(b.answer);

    if (!stem || !a || !optB || !c || !d) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 18)}...」选项不完整，已跳过。`);
      return;
    }
    if (!answer) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 18)}...」缺少合法答案（A/B/C/D），已跳过。`);
      return;
    }
    if (seenStems.has(stem)) {
      warnings.push(`第 ${idx + 1} 题「${stem.slice(0, 18)}...」题干重复，已自动去重跳过。`);
      return;
    }
    seenStems.add(stem);

    const chapter = resolveChapterId(b.chapter);
    const resolvedKn = resolveKnowledgeNode(
      b.knowledgeTag ?? "",
      chapter.chapterName,
      stem,
      b.dimension
    );

    questions.push({
      id: `q-imp-md-${baseTs}-${idx + 1}`,
      chapterId: chapter.chapterId,
      chapterName: chapter.chapterName,
      stem,
      options: [a, optB, c, d],
      answer,
      explanation: b.explanationLines.join("\n").trim() || "暂无解析（用户 Markdown 导入题目）",
      knowledgeTag: resolvedKn.tag,
      knowledgeNodeId: resolvedKn.nodeId,
      dimension: resolvedKn.dimension,
      difficulty: normalizeDifficulty(b.difficulty),
      tags: b.tags.length > 0 ? b.tags : [resolvedKn.tag],
      source: "imported-md",
      sourceLabel: `导入 MD · ${fileName}`,
    });
  });

  return { questions, warnings, format: "markdown" };
}

/**
 * 自动判断文件类型并导入
 */
export function parseQuestionBankAuto(
  rawText: string,
  fileName: string
): ExamImportResult {
  const clean = stripBom(rawText);
  const trimmed = clean.trim();
  const isJson =
    fileName.toLowerCase().endsWith(".json") ||
    trimmed.startsWith("[") ||
    trimmed.startsWith("{");
  return isJson
    ? parseJsonQuestionBank(clean, fileName)
    : parseMarkdownQuestionBank(clean, fileName);
}

export const SAMPLE_MARKDOWN_TEMPLATE = `# 自定义嵌入式题库示例（Markdown 模板）

## 第3章 ARM/MCU 架构与外设驱动

### 1. 在 STM32 中使用 DMA 循环模式接收串口不定长帧时，若配合 UART IDLE 中断计算本次接收字节数，应读取 DMA 的哪个寄存器？
- A. 外设基地址寄存器（CPAR）
- B. 剩余传输数据量寄存器（CNDTR / NDTR）
- C. 中断清除标志寄存器（IFCR）
- D. 时钟分频控制寄存器（RCC_CFGR）
> 答案：B
> 难度：L2
> 知识点：DMA 传输与双缓冲机制
> 维度：固件开发
> 标签：DMA, UART, IDLE, 环形缓冲
> 解析：DMA 每搬运一个元素，CNDTR 自动递减 1。因此本次写指针位置 = 缓冲总长度 - CNDTR，再结合上次读指针即可处理正常与回绕两种情况。

### 2. Cortex-M 微控制器在进入中断服务函数（ISR）时，若某外部中断未清除外设中断挂起标志即退出，系统会出现什么现象？
- A. 该中断永远不再触发
- B. 退出后立即反复重入同一 ISR，导致主程序饿死
- C. 芯片自动切入低功耗待机态
- D. 串口波特率自动加倍
> 答案：B
> 难度：L1
> 知识点：NVIC 中断优先级与嵌套
> 维度：固件开发
> 标签：NVIC, ISR, 中断标志
> 解析：外设挂起标志未清零会使 NVIC 持续看到有效中断请求，CPU 刚出栈又立刻进栈，形成中断风暴。

## 第5章 嵌入式总线与通信协议

### 3. I2C 从机在通信异常时持续拉低 SDA 导致主机报 BUSY 死锁，标准的 Bus Clear 恢复动作是？
- A. 断开上拉电阻并把 SDA 接电源正极
- B. 将 SCL 切为 GPIO 开漏输出连续发最多 9 个时钟脉冲释放 SDA，再发出 STOP 条件
- C. 连续发送 100 次 START 条件
- D. 将 I2C 速率调至 3.4MHz 强行覆盖
> 答案：B
> 难度：L2
> 知识点：I2C 总线仲裁与死锁恢复
> 维度：通信协议
> 标签：I2C, BusClear, 死锁
> 解析：遵循 NXP UM10204 规范，发最多 9 个 SCL 脉冲让从机移出剩余位并释放 SDA，随后补发 STOP 恢复总线空闲态。

### 4. 在工业 RS-485 半双工通信中，MCU 发送完最后一帧数据切换收发器 DE 引脚回接收态前，应当等待串口的哪个标志位？
- A. 发送数据寄存器空标志（TXE）
- B. 发送完成标志（TC，移位寄存器全部位均已发完）
- C. 接收非空标志（RXNE）
- D. 帧校验错误标志（FE）
> 答案：B
> 难度：L2
> 知识点：UART / RS-232 / RS-485 串口通信
> 维度：通信协议
> 标签：RS485, UART, TC, 半双工
> 解析：TXE 置位时最后一个字节刚进入移位寄存器尚未发完，过早拉低 DE 会截断尾字节，必须等待 TC 置位后再切回接收态。
`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    name: "嵌入式自定义题库示例",
    version: "1.0",
    questions: [
      {
        chapterName: "第4章 嵌入式实时操作系统 (RTOS)",
        stem: "在 FreeRTOS 中，高优先级任务等待低优先级任务持有的互斥量时，通过哪种机制防止中等优先级任务造成无界阻塞？",
        options: [
          "禁用全部硬件中断",
          "优先级继承机制（临时提升互斥量持有者优先级）",
          "直接杀死低优先级任务",
          "把高优先级任务永久降级",
        ],
        answer: "B",
        explanation:
          "互斥量（Mutex）支持优先级继承：当高优先级任务阻塞等待时，内核临时把持有者优先级抬升到与等待者一致，避免中优先级任务插队造成优先级反转。",
        knowledgeTag: "信号量、互斥量与优先级反转",
        dimension: "固件开发",
        difficulty: "L2",
        tags: ["FreeRTOS", "Mutex", "优先级反转"],
      },
      {
        chapterName: "第7章 嵌入式 C、软件工程与可靠性安全",
        stem: "使用 32 位无符号系统毫秒计数 uint32_t now 与 start 判断是否超过 500ms 时，可安全免疫 49.7 天计数回绕溢出的写法是？",
        options: [
          "if (now >= start + 500)",
          "if ((uint32_t)(now - start) >= 500U)",
          "if ((int32_t)now - (int32_t)start >= 500)",
          "if (now > 500)",
        ],
        answer: "B",
        explanation:
          "无符号整型减法严格遵守模 2^32 运算，即使 now 已溢出回绕至较小值，(uint32_t)(now - start) 依然等于真实经过的毫秒数。",
        knowledgeTag: "嵌入式 C 内存模型与关键字",
        dimension: "固件开发",
        difficulty: "L2",
        tags: ["C语言", "无符号回绕", "定时器"],
      },
    ],
  },
  null,
  2
);

export const IMPORT_FORMAT_GUIDE = `### 题库导入格式说明

支持 **.md (Markdown)** 与 **.json** 两种格式，导入后自动合并进题库，与内置 343 题同等参与 **FSRS 间隔重复调度、能力画像演化、每日计划与错题图谱**。

#### 1. Markdown 格式（参考 EmbedHub 简洁结构）
- 使用 \`## 章节名\` 划分章节（可写内置大纲章节名或自定义章节名）；
- 使用 \`### 1. 题干内容\` 或 \`1. 题干内容\` 开启一道题；
- 紧跟四行选项：\`- A. ...\`、\`- B. ...\`、\`- C. ...\`、\`- D. ...\`；
- 元信息行（可用 \`>\` 引用或直接书写）：
  - \`> 答案：B\`（必填，A/B/C/D）
  - \`> 难度：L2\`（可选，L1–L4，默认 L2）
  - \`> 知识点：DMA 传输与双缓冲机制\`（可选，用于挂载/合并 FSRS 卡片）
  - \`> 维度：固件开发\`（可选，缺省时自动按关键词归类至六维画像）
  - \`> 解析：...\`（支持多行详细解析）

#### 2. JSON 格式
顶层为题目数组或 \`{ "questions": [ ... ] }\`，每道题包含 \`stem\`、\`options\`（4 项数组）、\`answer\`（A/B/C/D）、\`explanation\`、\`chapterName\`、\`knowledgeTag\`、\`difficulty\`（L1–L4）。`;
