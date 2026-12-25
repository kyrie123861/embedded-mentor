/**
 * 本地离线混合检索（BM25 关键词 + 字符二元组语义近似 + 标签加权）
 * 借鉴来源：OpenTutor (MIT) 混合 RAG 与 DeepTutor (Apache 2.0) 强制引用出处机制
 */
import type { CitationRef, KnowledgeDoc } from "@/types/models";

function tokenize(text: string): string[] {
  const normalized = text.toLowerCase();
  const asciiTokens = normalized.match(/[a-z0-9_]+/g) ?? [];
  const cjkChars = normalized.match(/[\u4e00-\u9fa5]/g) ?? [];
  const cjkBigrams: string[] = [];
  for (let i = 0; i < cjkChars.length - 1; i++) {
    cjkBigrams.push(cjkChars[i] + cjkChars[i + 1]);
  }
  return [...asciiTokens, ...cjkChars, ...cjkBigrams];
}

export interface SearchHit {
  doc: KnowledgeDoc;
  score: number;
  matchedTerms: string[];
}

export function hybridSearchKnowledge(
  query: string,
  docs: KnowledgeDoc[],
  topK = 3
): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const qTokens = Array.from(new Set(tokenize(q)));
  if (qTokens.length === 0) return [];

  // Document frequency for IDF
  const df = new Map<string, number>();
  const docTokenLists = docs.map((d) => {
    const tokens = tokenize(`${d.title} ${d.chapter} ${d.tags.join(" ")} ${d.content}`);
    const unique = new Set(tokens);
    for (const t of unique) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
    return tokens;
  });

  const avgLen =
    docTokenLists.reduce((acc, arr) => acc + arr.length, 0) / Math.max(1, docs.length);
  const k1 = 1.4;
  const b = 0.75;

  const hits: SearchHit[] = [];

  docs.forEach((doc, idx) => {
    const tokens = docTokenLists[idx];
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

    let bm25 = 0;
    const matched = new Set<string>();

    for (const qt of qTokens) {
      const freq = tf.get(qt) ?? 0;
      if (freq > 0) {
        matched.add(qt);
        const docFreq = df.get(qt) ?? 1;
        const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
        const num = freq * (k1 + 1);
        const den = freq + k1 * (1 - b + b * (tokens.length / Math.max(1, avgLen)));
        bm25 += idf * (num / den);
      }
    }

    // Tag & title exact boost (semantic rerank proxy)
    const lowerQ = q.toLowerCase();
    let boost = 0;
    for (const tag of doc.tags) {
      if (lowerQ.includes(tag.toLowerCase())) {
        boost += 2.2;
        matched.add(tag);
      }
    }
    if (doc.title.toLowerCase().includes(lowerQ)) {
      boost += 3.0;
    }

    const total = bm25 + boost;
    if (total > 0.25) {
      hits.push({
        doc,
        score: Number(total.toFixed(2)),
        matchedTerms: Array.from(matched).slice(0, 6),
      });
    }
  });

  return hits.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function hitsToCitations(hits: SearchHit[]): CitationRef[] {
  return hits.map(({ doc }) => ({
    docTitle: doc.title,
    chapter: doc.chapter,
    snippet: doc.content.split("\n").slice(0, 2).join(" "),
    sourceType:
      doc.layer === "public"
        ? "public"
        : doc.layer === "manual-index"
        ? "manual"
        : "personal",
  }));
}
