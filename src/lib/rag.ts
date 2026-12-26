/**
 * 本地离线混合检索（BM25 关键词召回 + 1024 维本地语义哈希向量余弦相似度 + 强相关性门控）
 * 借鉴来源：OpenTutor (MIT) 混合 RAG 与 DeepTutor (Apache 2.0) 强制引用出处机制
 */
import type { CitationRef, KnowledgeDoc } from "@/types/models";

const EMBED_DIM = 1024;

// 常见中英文停用词（避免日常虚词在无关查询时产生虚假召回）
const STOP_WORDS = new Set([
  "的", "了", "是", "在", "我", "有", "和", "就", "不", "人", "都", "一", "上", "也",
  "很", "到", "说", "要", "去", "你", "会", "着", "看", "好", "这", "那", "吗", "呢",
  "啊", "吧", "把", "被", "让", "给", "对", "与", "或", "及", "等", "之", "而", "但",
  "如果", "什么", "怎么", "如何", "为什么", "请问", "一下", "可以", "应该", "没有", "一个",
  "帮我", "查一下", "查询", "告诉", "需要", "注意",
  "the", "and", "for", "with", "this", "that", "from", "into", "are", "was", "were",
  "have", "has", "not", "but", "can", "how", "what", "why", "when", "where", "is", "of",
  "to", "in", "on", "at", "by", "as", "it", "an", "or", "be",
]);

// 嵌入式领域高频泛词：配合具体术语时可用于辅助排序，但单独出现不作为强证据召回依据
const GENERIC_DOMAIN_WORDS = new Set([
  "芯片", "手册", "文档", "索引", "基础", "通用", "教程", "系统", "代码", "程序",
  "问题", "方法", "配置", "说明", "介绍", "指南", "参考", "设备", "模块", "原理",
  "片手", "册里",
]);

// 同义词与嵌入式术语扩展（支持中文短语级匹配，提高中英文混搜召回率）
const SYNONYM_MAP: Record<string, string[]> = {
  "中断": ["interrupt", "irq", "isr", "nvic", "callback"],
  "interrupt": ["中断", "irq", "isr", "callback"],
  "dma": ["dma", "direct memory access", "channel", "stream", "transfer", "callback"],
  "直接存储器访问": ["dma", "direct memory access", "channel", "stream", "transfer", "callback"],
  "直接内存访问": ["dma", "direct memory access", "channel", "stream", "transfer", "callback"],
  "优先级反转": ["priority", "inversion", "mutex", "inheritance", "freertos", "rtos", "semaphore"],
  "priority inversion": ["priority", "inversion", "mutex", "inheritance", "freertos", "rtos", "semaphore"],
  "串口": ["uart", "usart", "serial", "baud", "rx", "tx"],
  "uart": ["串口", "usart", "serial", "baud"],
  "i2c": ["i2c", "iic", "sda", "scl", "pullup", "bus"],
  "spi": ["spi", "cpol", "cpha", "mosi", "miso", "sck"],
  "定时器": ["timer", "tim", "pwm", "prescaler", "arr", "psc"],
  "看门狗": ["watchdog", "wdt", "iwdg", "wwdg", "reset"],
  "崩溃": ["fault", "hardfault", "panic", "guru", "crash", "backtrace"],
  "死锁": ["busy", "hang", "lockup", "deadlock", "timeout"],
  "显存": ["buffer", "lvgl", "lcd", "display", "flush"],
  "坐标": ["tf2", "transform", "frame", "ros2"],
  "上拉": ["pullup", "pull-up", "i2c", "sda", "scl"],
  "互斥": ["mutex", "semaphore", "lock", "priority"],
  "信号量": ["semaphore", "mutex", "isr"],
  "任务": ["task", "thread", "freertos", "rtos", "scheduler"],
};

function isSubstantiveToken(tok: string): boolean {
  if (!tok || STOP_WORDS.has(tok)) return false;
  // 英文/数字术语至少 2 字符（保留单字符技术符号无意义）
  if (/^[a-z0-9_]+$/.test(tok)) return tok.length >= 2;
  // 中文优先使用 2 字及以上双字词，单字仅用于极短单字查询补充且降权
  return tok.length >= 2;
}

function tokenize(text: string): { all: string[]; substantive: string[] } {
  const normalized = text.toLowerCase();
  const asciiTokens = (normalized.match(/[a-z0-9_]+/g) ?? []).filter(
    (t) => t.length >= 2 && !STOP_WORDS.has(t)
  );
  const cjkRuns = normalized.match(/[\u4e00-\u9fa5]+/g) ?? [];
  const cjkBigrams: string[] = [];
  const cjkSingles: string[] = [];

  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i++) {
      const ch = run[i];
      if (!STOP_WORDS.has(ch)) cjkSingles.push(ch);
      if (i < run.length - 1) {
        const bg = ch + run[i + 1];
        if (!STOP_WORDS.has(bg)) cjkBigrams.push(bg);
      }
    }
  }

  const substantive = [...asciiTokens, ...cjkBigrams];
  const all = [...substantive, ...cjkSingles];
  return { all, substantive };
}

function expandQueryTokens(
  rawSubstantive: string[],
  lowerQuery: string
): {
  rawSet: Set<string>;
  expanded: string[];
  phraseExpanded: boolean;
} {
  const rawSet = new Set(rawSubstantive);
  const expanded = new Set(rawSubstantive);
  let phraseExpanded = false;

  for (const t of rawSubstantive) {
    const syns = SYNONYM_MAP[t];
    if (syns) {
      for (const s of syns) {
        for (const st of tokenize(s).substantive) {
          expanded.add(st);
        }
      }
    }
  }

  // 多字中文/英文专业短语整串匹配（如「优先级反转」「直接存储器访问」）
  for (const [key, syns] of Object.entries(SYNONYM_MAP)) {
    if (key.length > 2 && lowerQuery.includes(key)) {
      phraseExpanded = true;
      for (const s of syns) {
        for (const st of tokenize(s).substantive) {
          expanded.add(st);
          rawSet.add(st); // 精准短语同义词享受主词权重，避免「直接存储器访问」被泛词压过
        }
      }
    }
  }

  return { rawSet, expanded: Array.from(expanded), phraseExpanded };
}

/**
 * 剥离查询中的高频泛元词（防止「文档索引基础教程」拼接产生「档索/引基/础教」伪双字词绕过门控）
 */
function stripGenericDomainPhrases(text: string): string {
  let cleaned = text.toLowerCase();
  const sortedGenerics = Array.from(GENERIC_DOMAIN_WORDS).sort((a, b) => b.length - a.length);
  for (const gw of sortedGenerics) {
    cleaned = cleaned.split(gw).join(" ");
  }
  return cleaned;
}

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 本地 1024 维特征哈希语义向量（L2 归一化），仅编码实质性词元以压低无关碰撞噪声
 */
export function embedTextLocal(text: string): Float32Array {
  const vec = new Float32Array(EMBED_DIM);
  const { substantive } = tokenize(text);
  for (const tok of substantive) {
    const h = fnv1aHash(tok);
    const idx = h % EMBED_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * 1.5;
  }
  let norm = 0;
  for (let i = 0; i < EMBED_DIM; i++) norm += vec[i] * vec[i];
  if (norm === 0) return vec;
  norm = Math.sqrt(norm);
  for (let i = 0; i < EMBED_DIM; i++) vec[i] /= norm;
  return vec;
}

function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

const vectorCache = new Map<string, { sig: string; vec: Float32Array }>();

function getDocVector(doc: KnowledgeDoc): Float32Array {
  const sig = `${doc.id}:${doc.version}:${doc.content.length}:v2`;
  const cached = vectorCache.get(doc.id);
  if (cached && cached.sig === sig) return cached.vec;
  const text = `${doc.title} ${doc.chapter} ${doc.chipFamily ?? ""} ${doc.peripheral ?? ""} ${doc.protocol ?? ""} ${doc.tags.join(" ")} ${doc.content.slice(0, 1200)}`;
  const vec = embedTextLocal(text);
  vectorCache.set(doc.id, { sig, vec });
  return vec;
}

export interface SearchHit {
  doc: KnowledgeDoc;
  score: number;
  bm25Score: number;
  vectorScore: number;
  matchedTerms: string[];
}

export function hybridSearchKnowledge(
  query: string,
  docs: KnowledgeDoc[],
  topK = 5
): SearchHit[] {
  const q = query.trim();
  if (!q || docs.length === 0) return [];
  if (!Number.isFinite(topK) || topK <= 0) return [];
  const safeTopK = Math.floor(topK);

  const lowerQ = q.toLowerCase();
  // 先剥离泛元词再做词元化，避免「文档索引基础教程」跨词拼接出伪双字词绕过门控
  const strippedQ = stripGenericDomainPhrases(lowerQ);
  const strippedTok = tokenize(strippedQ);
  const strippedSubstantive = Array.from(
    new Set(strippedTok.substantive.filter(isSubstantiveToken))
  );

  // 检查是否命中了多字短语同义词（如「直接存储器访问」「优先级反转」）
  const hasPhraseSynonym = Object.keys(SYNONYM_MAP).some(
    (k) => k.length > 2 && lowerQ.includes(k)
  );

  // 若剥离泛词后既无任何实质词元，又未命中多字专业短语同义词，则属于纯泛词/停用词查询，直接返回空
  if (strippedSubstantive.length === 0 && !hasPhraseSynonym) {
    // 允许单字专业查询仅当原文是单字非停用词且非泛词时
    const singleFallback = strippedTok.all.filter(
      (t) => !STOP_WORDS.has(t) && !GENERIC_DOMAIN_WORDS.has(t)
    );
    if (singleFallback.length === 0) return [];
  }

  const effectiveRaw =
    strippedSubstantive.length > 0
      ? strippedSubstantive
      : Array.from(
          new Set(
            strippedTok.all.filter(
              (t) => !STOP_WORDS.has(t) && !GENERIC_DOMAIN_WORDS.has(t)
            )
          )
        );

  const { rawSet, expanded: qTokens } = expandQueryTokens(effectiveRaw, lowerQ);
  if (qTokens.length === 0) return [];
  const qVec = embedTextLocal(`${strippedQ} ${qTokens.join(" ")}`);

  const df = new Map<string, number>();
  const docTokenLists = docs.map((d) => {
    const { substantive } = tokenize(
      `${d.title} ${d.chapter} ${d.sourceRepo ?? ""} ${d.chipFamily ?? ""} ${d.peripheral ?? ""} ${d.protocol ?? ""} ${d.tags.join(" ")} ${d.content}`
    );
    const unique = new Set(substantive);
    for (const t of unique) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
    return substantive;
  });

  const avgLen =
    docTokenLists.reduce((acc, arr) => acc + arr.length, 0) / Math.max(1, docs.length);
  const k1 = 1.4;
  const b = 0.75;

  const scored: SearchHit[] = [];

  docs.forEach((doc, idx) => {
    const tokens = docTokenLists[idx];
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

    let bm25 = 0;
    let specificTermHits = 0;
    const matched = new Set<string>();

    for (const qt of qTokens) {
      const freq = tf.get(qt) ?? 0;
      if (freq > 0) {
        matched.add(qt);
        const isRaw = rawSet.has(qt);
        const isGeneric = GENERIC_DOMAIN_WORDS.has(qt);
        if (!isGeneric) {
          specificTermHits++;
        }
        const docFreq = df.get(qt) ?? 1;
        const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
        const num = freq * (k1 + 1);
        const den = freq + k1 * (1 - b + b * (tokens.length / Math.max(1, avgLen)));
        const w = isGeneric ? 0.2 : isRaw ? 1.0 : 0.65;
        bm25 += w * idf * (num / den);
      }
    }

    // 标题 / 标签 / 外设 / 芯片 / 协议精准命中加权（ASCII 标签强制完整词边界匹配，避免 "ST" 误命中 "STM9999"）
    const matchesTagOrField = (needle: string): boolean => {
      const lt = needle.toLowerCase().trim();
      if (lt.length < 2) return false;
      if (/^[a-z0-9_]+$/.test(lt)) {
        return rawSet.has(lt);
      }
      // 含斜杠/横杠/空格的组合字段拆成独立片段逐一校验词边界
      const parts = lt.split(/[/\s]+/).filter((p) => p.length >= 2);
      if (parts.length > 1) {
        return parts.some((p) =>
          /^[a-z0-9_]+$/.test(p) ? rawSet.has(p) : lowerQ.includes(p)
        );
      }
      return lowerQ.includes(lt);
    };

    let boost = 0;
    for (const tag of doc.tags) {
      const lt = tag.toLowerCase();
      if (matchesTagOrField(lt)) {
        boost += GENERIC_DOMAIN_WORDS.has(lt) ? 0.25 : 2.2;
        matched.add(tag);
      }
    }
    for (const field of [doc.chipFamily, doc.peripheral, doc.protocol]) {
      if (field && matchesTagOrField(field)) {
        boost += 1.6;
        matched.add(field);
      }
    }
    if (lowerQ.length >= 3 && doc.title.toLowerCase().includes(lowerQ)) {
      boost += 3.0;
    }

    const hasLexicalGround = specificTermHits > 0 || boost >= 1.5;

    // 严格门控：本地特征哈希向量若无真实实质词/同义词/标签命中，余弦值纯属哈希碰撞噪声，直接过滤
    if (!hasLexicalGround) {
      return;
    }

    const vecSim = Math.max(0, cosineSim(qVec, getDocVector(doc)));
    const total = bm25 + vecSim * 2.2 + boost;

    // 强相关性门槛：精准标签/标题命中直接放行，否则要求真实 BM25 >= 1.25 且混合总分 >= 1.8
    const passedGate = boost >= 1.5 || (bm25 >= 1.25 && total >= 1.8);

    if (passedGate) {
      scored.push({
        doc,
        score: Number(total.toFixed(2)),
        bm25Score: Number(bm25.toFixed(2)),
        vectorScore: Number(vecSim.toFixed(3)),
        matchedTerms: Array.from(matched).slice(0, 6),
      });
    }
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, safeTopK);
}

export function hitsToCitations(hits: SearchHit[]): CitationRef[] {
  return hits.map(({ doc }) => ({
    docTitle: doc.title,
    chapter: doc.pageNumber ? `${doc.chapter}（第 ${doc.pageNumber} 页）` : doc.chapter,
    snippet: doc.content.split("\n").filter(Boolean).slice(0, 2).join(" "),
    sourceType:
      doc.layer === "public"
        ? "public"
        : doc.layer === "manual-index"
        ? "manual"
        : "personal",
  }));
}
