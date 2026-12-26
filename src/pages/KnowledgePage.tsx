import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileUp,
  GraduationCap,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  XCircle,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/common/MarkdownRenderer";
import { BUILTIN_EXAM_QUESTIONS } from "@/data/examBank";
import { buildLinkedDrillForKnowledgeDoc } from "@/lib/drillGenerator";
import { matchQuestionsForKnowledgeDoc } from "@/lib/examScheduler";
import {
  parseLocalPdfBytesToKnowledgeDocs,
  parseLocalPdfToKnowledgeDocs,
} from "@/lib/pdfImporter";
import { hybridSearchKnowledge } from "@/lib/rag";
import {
  isTauriRuntime,
  nativePickOpenFile,
  nativeReadBinaryFileBytes,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type { ExamAnswerLetter, KnowledgeDoc } from "@/types/models";

export function KnowledgePage() {
  const knowledgeDocs = useAppStore((s) => s.knowledgeDocs);
  const customQuestions = useAppStore((s) => s.customQuestions);
  const addPersonalDoc = useAppStore((s) => s.addPersonalDoc);
  const addPersonalDocsBulk = useAppStore((s) => s.addPersonalDocsBulk);
  const completeKnowledgeDrill = useAppStore((s) => s.completeKnowledgeDrill);
  const submitExamAnswer = useAppStore((s) => s.submitExamAnswer);
  const openExamWithFocus = useAppStore((s) => s.openExamWithFocus);
  const refreshLocalKnowledgeIndex = useAppStore((s) => s.refreshLocalKnowledgeIndex);
  const kbVersion = useAppStore((s) => s.kbVersion);

  const [layerFilter, setLayerFilter] = useState<"all" | KnowledgeDoc["layer"]>("all");
  const [chipFilter, setChipFilter] = useState<string>("all");
  const [periphFilter, setPeriphFilter] = useState<string>("all");
  const [protoFilter, setProtoFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [selectedDocId, setSelectedDocId] = useState<string>(knowledgeDocs[0]?.id ?? "");
  const [showImport, setShowImport] = useState(false);

  // PDF 导入状态（支持页码范围与分批导入 + 截断提醒 + 去重统计）
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfImporting, setPdfImporting] = useState(false);
  const [pdfStartPage, setPdfStartPage] = useState("1");
  const [pdfEndPage, setPdfEndPage] = useState("80");
  const [lastPdfPath, setLastPdfPath] = useState<string>("");
  const [pdfNotice, setPdfNotice] = useState<{
    kind: "ok" | "warn" | "error";
    text: string;
    nextStart?: number;
    totalPages?: number;
  } | null>(null);

  // 手动导入表单
  const [newTitle, setNewTitle] = useState("");
  const [newChapter, setNewChapter] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newContent, setNewContent] = useState("");

  // 底部联动攻坚题与同知识点嵌入刷题状态
  const [drillAnswer, setDrillAnswer] = useState("");
  const [drillResult, setDrillResult] = useState<Record<string, "passed" | "failed">>({});
  const [showDrillHint, setShowDrillHint] = useState(false);
  const drillStartRef = useRef<number>(Date.now());
  const [quizFeedback, setQuizFeedback] = useState<
    Record<string, { selected: ExamAnswerLetter; isCorrect: boolean; fsrsRating: string }>
  >({});

  const allQuestions = useMemo(
    () => [...customQuestions, ...BUILTIN_EXAM_QUESTIONS],
    [customQuestions]
  );

  const chipOptions = useMemo(
    () =>
      Array.from(
        new Set(knowledgeDocs.map((d) => d.chipFamily).filter(Boolean) as string[])
      ),
    [knowledgeDocs]
  );
  const periphOptions = useMemo(
    () =>
      Array.from(
        new Set(knowledgeDocs.map((d) => d.peripheral).filter(Boolean) as string[])
      ),
    [knowledgeDocs]
  );
  const protoOptions = useMemo(
    () =>
      Array.from(
        new Set(knowledgeDocs.map((d) => d.protocol).filter(Boolean) as string[])
      ),
    [knowledgeDocs]
  );

  const filteredDocs = useMemo(() => {
    const base = knowledgeDocs.filter((d) => {
      if (layerFilter !== "all" && d.layer !== layerFilter) return false;
      if (chipFilter !== "all" && d.chipFamily !== chipFilter) return false;
      if (periphFilter !== "all" && d.peripheral !== periphFilter) return false;
      if (protoFilter !== "all" && d.protocol !== protoFilter) return false;
      return true;
    });
    if (!query.trim()) return base;
    return hybridSearchKnowledge(query, base, 30).map((h) => h.doc);
  }, [knowledgeDocs, layerFilter, chipFilter, periphFilter, protoFilter, query]);

  const selectedDoc =
    filteredDocs.find((d) => d.id === selectedDocId) ?? filteredDocs[0] ?? null;

  const linkedDrill = useMemo(
    () => (selectedDoc ? buildLinkedDrillForKnowledgeDoc(selectedDoc) : null),
    [selectedDoc]
  );

  const linkedExamQuestions = useMemo(
    () => (selectedDoc ? matchQuestionsForKnowledgeDoc(selectedDoc, allQuestions, 2) : []),
    [selectedDoc, allQuestions]
  );

  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setDrillAnswer("");
    setShowDrillHint(false);
    drillStartRef.current = Date.now();
  };

  const handleAddPersonal = () => {
    if (!newTitle.trim() || !newContent.trim()) return;
    addPersonalDoc({
      title: newTitle.trim(),
      layer: "personal",
      category: "个人笔记",
      chapter: newChapter.trim() || "本地导入资料",
      content: newContent.trim(),
      sourceRepo: "个人本地笔记",
      license: "用户个人本地数据",
      tags: newTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setNewTitle("");
    setNewChapter("");
    setNewTags("");
    setNewContent("");
    setShowImport(false);
  };

  const applyPdfImportResult = (
    res: Awaited<ReturnType<typeof parseLocalPdfBytesToKnowledgeDocs>>,
    sourcePath?: string
  ) => {
    if (res.docs.length === 0) {
      setPdfNotice({
        kind: "warn",
        text: `「${res.fileName}」共 ${res.totalPages} 页，检查范围第 ${res.rangeStart}-${res.rangeEnd} 页未提取到可读文本（可能为纯扫描图片 PDF 或空白页）。`,
      });
      return;
    }
    const { added, skippedDuplicates } = addPersonalDocsBulk(res.docs);
    setLayerFilter("personal");
    if (sourcePath) setLastPdfPath(sourcePath);

    const dupNote = skippedDuplicates > 0 ? `，自动跳过重复已导入 ${skippedDuplicates} 页` : "";
    const emptyNote = res.skippedEmptyPages > 0 ? `，跳过空白/图页 ${res.skippedEmptyPages} 页` : "";
    const truncNote = res.truncated
      ? ` 【已分批截断：全书共 ${res.totalPages} 页，仅导入第 ${res.rangeStart}-${res.rangeEnd} 页，可调整页码范围或点击「继续导入下一批」】`
      : "";

    setPdfNotice({
      kind: res.truncated || skippedDuplicates > 0 ? "warn" : "ok",
      text: `已切分「${res.fileName}」：全书共 ${res.totalPages} 页，本次范围第 ${res.rangeStart}-${res.rangeEnd} 页，新增入库 ${added} 页${dupNote}${emptyNote}。${truncNote}`,
      nextStart: res.rangeEnd < res.totalPages ? res.rangeEnd + 1 : undefined,
      totalPages: res.totalPages,
    });
  };

  const runPdfImportFromNativePath = async (
    picked: string,
    overrideStart?: number,
    overrideEnd?: number
  ) => {
    setPdfImporting(true);
    setPdfNotice(null);
    try {
      const bytes = await nativeReadBinaryFileBytes(picked);
      const fileName = picked.split(/[\\/]/).pop() || picked;
      const startPage = overrideStart ?? (Number(pdfStartPage) > 0 ? Number(pdfStartPage) : 1);
      const endPage = overrideEnd ?? (Number(pdfEndPage) > 0 ? Number(pdfEndPage) : startPage + 79);
      const res = await parseLocalPdfBytesToKnowledgeDocs(fileName, bytes, {
        startPage,
        endPage,
        maxPages: 80,
      });
      applyPdfImportResult(res, picked);
    } catch (err) {
      setPdfNotice({
        kind: "error",
        text: `PDF 解析失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setPdfImporting(false);
    }
  };

  const handleTriggerPdfImport = async () => {
    if (!isTauriRuntime()) {
      pdfInputRef.current?.click();
      return;
    }
    try {
      const picked = await nativePickOpenFile(
        "选择芯片手册 PDF",
        "PDF 手册 (*.pdf)|*.pdf|所有文件 (*.*)|*.*"
      );
      if (!picked) return;
      await runPdfImportFromNativePath(picked);
    } catch (err) {
      setPdfNotice({
        kind: "error",
        text: `选择 PDF 失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfImporting(true);
    setPdfNotice(null);
    try {
      const startPage = Number(pdfStartPage) > 0 ? Number(pdfStartPage) : 1;
      const endPage = Number(pdfEndPage) > 0 ? Number(pdfEndPage) : startPage + 79;
      const res = await parseLocalPdfToKnowledgeDocs(file, {
        startPage,
        endPage,
        maxPages: 80,
      });
      applyPdfImportResult(res);
    } catch (err) {
      setPdfNotice({
        kind: "error",
        text: `PDF 解析失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setPdfImporting(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const handleSubmitLinkedDrill = () => {
    if (!selectedDoc || !linkedDrill || !drillAnswer.trim()) return;
    let passed = false;
    try {
      passed = new RegExp(linkedDrill.expectedPattern, "i").test(drillAnswer.trim());
    } catch {
      passed = drillAnswer.trim().length >= 6;
    }
    const elapsedSec = (Date.now() - drillStartRef.current) / 1000;
    completeKnowledgeDrill({
      nodeId: linkedDrill.nodeId,
      nodeName: linkedDrill.nodeName,
      category: linkedDrill.category,
      manualChapter: selectedDoc.chapter,
      passed,
      elapsedSec,
    });
    setDrillResult((prev) => ({ ...prev, [selectedDoc.id]: passed ? "passed" : "failed" }));
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      {/* 隐藏 PDF 文件选择器 */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handleImportPdf(e)}
        className="hidden"
      />

      {/* 标题栏 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">知识文库</h1>
          <p className="mt-1 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
            本地离线索引 v{kbVersion} · {knowledgeDocs.length} 条目 · 本地 BM25 + 1024 维向量混合检索
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[12.5px]">
            <span className="text-[var(--text-muted)]">PDF页码</span>
            <input
              type="number"
              min={1}
              value={pdfStartPage}
              onChange={(e) => setPdfStartPage(e.target.value)}
              className="font-mono-data w-14 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[12px]"
              title="PDF 起始页"
            />
            <span className="text-[var(--text-muted)]">-</span>
            <input
              type="number"
              min={1}
              value={pdfEndPage}
              onChange={(e) => setPdfEndPage(e.target.value)}
              className="font-mono-data w-14 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[12px]"
              title="PDF 结束页（单批最多 80 页）"
            />
          </div>
          <button
            onClick={() => {
              const info = refreshLocalKnowledgeIndex();
              setPdfNotice({
                kind: "ok",
                text: `本地索引已刷新（v${info.version}）：共 ${info.total} 篇（开源文档 ${info.publicCount} / 手册索引 ${info.manualCount} / 个人笔记与 PDF ${info.personalCount}）。`,
              });
            }}
            className="btn-ghost"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>刷新本地索引</span>
          </button>
          <button
            onClick={() => void handleTriggerPdfImport()}
            disabled={pdfImporting}
            className="btn-secondary"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>{pdfImporting ? "正在切分 PDF..." : "导入 PDF 手册"}</span>
          </button>
          <button onClick={() => setShowImport(!showImport)} className="btn-primary">
            <Plus className="h-3.5 w-3.5" />
            <span>录入个人笔记</span>
          </button>
        </div>
      </div>

      {pdfNotice && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xs)] border px-4 py-2.5 text-[13.5px]"
          style={{
            borderColor:
              pdfNotice.kind === "error"
                ? "var(--status-fail)"
                : pdfNotice.kind === "warn"
                ? "var(--status-warn)"
                : "var(--status-pass)",
            backgroundColor:
              pdfNotice.kind === "error"
                ? "var(--status-fail-soft)"
                : pdfNotice.kind === "warn"
                ? "var(--status-warn-soft)"
                : "var(--status-pass-soft)",
            color:
              pdfNotice.kind === "error"
                ? "var(--status-fail)"
                : pdfNotice.kind === "warn"
                ? "var(--status-warn)"
                : "var(--status-pass)",
          }}
        >
          <span className="min-w-0 flex-1">{pdfNotice.text}</span>
          {pdfNotice.nextStart && lastPdfPath && (
            <button
              disabled={pdfImporting}
              onClick={() => {
                const nextEnd = Math.min(
                  pdfNotice.totalPages ?? pdfNotice.nextStart! + 79,
                  pdfNotice.nextStart! + 79
                );
                setPdfStartPage(String(pdfNotice.nextStart));
                setPdfEndPage(String(nextEnd));
                void runPdfImportFromNativePath(lastPdfPath, pdfNotice.nextStart, nextEnd);
              }}
              className="btn-secondary !py-1 text-[12.5px] shrink-0"
            >
              继续导入第 {pdfNotice.nextStart}-{Math.min(pdfNotice.totalPages ?? pdfNotice.nextStart + 79, pdfNotice.nextStart + 79)} 页
            </button>
          )}
        </div>
      )}

      {/* 手动录入表单 */}
      {showImport && (
        <section className="blueprint-card space-y-4 p-5">
          <h2 className="section-title m-0">导入至个人知识层（仅存本机）</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="资料标题"
              className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
            />
            <input
              value={newChapter}
              onChange={(e) => setNewChapter(e.target.value)}
              placeholder="出处章节（如 RM0008 §13.3）"
              className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
            />
            <input
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="标签（空格分隔）"
              className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
            />
          </div>
          <textarea
            rows={4}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="粘贴芯片手册片段、外设配置笔记或排障记录..."
            className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[14px]"
          />
          <div className="flex justify-end">
            <button onClick={handleAddPersonal} className="btn-secondary">
              写入知识库
            </button>
          </div>
        </section>
      )}

      {/* 检索栏 + 按来源/芯片/外设/协议分类过滤 */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="混合检索：DMA 中断、UART、I2C、SPI、FreeRTOS、Guru Meditation、ROS2 TF2..."
              className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-[14px]"
            />
          </div>
          {(
            [
              ["all", "全部"],
              ["public", "开源文档"],
              ["manual-index", "手册/GPL索引"],
              ["personal", "本地PDF/笔记"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setLayerFilter(id)}
              className={
                layerFilter === id
                  ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                  : "btn-ghost"
              }
            >
              {label}
            </button>
          ))}
        </div>

        {/* 芯片 / 外设 / 协议三维度筛选 */}
        <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
          <select
            value={chipFilter}
            onChange={(e) => setChipFilter(e.target.value)}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[13px]"
          >
            <option value="all">按芯片：全部</option>
            {chipOptions.map((c) => (
              <option key={c} value={c}>
                芯片 · {c}
              </option>
            ))}
          </select>

          <select
            value={periphFilter}
            onChange={(e) => setPeriphFilter(e.target.value)}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[13px]"
          >
            <option value="all">按外设：全部</option>
            {periphOptions.map((p) => (
              <option key={p} value={p}>
                外设 · {p}
              </option>
            ))}
          </select>

          <select
            value={protoFilter}
            onChange={(e) => setProtoFilter(e.target.value)}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[13px]"
          >
            <option value="all">按协议：全部</option>
            {protoOptions.map((p) => (
              <option key={p} value={p}>
                协议 · {p}
              </option>
            ))}
          </select>

          {(chipFilter !== "all" || periphFilter !== "all" || protoFilter !== "all") && (
            <button
              onClick={() => {
                setChipFilter("all");
                setPeriphFilter("all");
                setProtoFilter("all");
              }}
              className="btn-ghost !py-1"
            >
              重置筛选
            </button>
          )}
        </div>
      </div>

      {/* 左右分栏：列表 + 文档详情（含来源徽章与底部联动攻坚题） */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="blueprint-card max-h-[640px] divide-y divide-[var(--border-subtle)] overflow-y-auto px-4 lg:col-span-5">
          {filteredDocs.length === 0 ? (
            <div className="py-12 text-center text-[14px] text-[var(--text-muted)]">
              未检索到匹配条目
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const active = selectedDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  onClick={() => handleSelectDoc(doc.id)}
                  className={`w-full cursor-pointer py-3.5 text-left transition-colors ${
                    active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  <div className="text-[14.5px] font-semibold leading-snug">{doc.title}</div>
                  <div className="mt-1 truncate font-mono-data text-[12px] text-[var(--text-secondary)]">
                    {doc.sourceRepo ?? doc.category} · {doc.license}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                    {doc.chipFamily && <span>[{doc.chipFamily}]</span>}
                    {doc.peripheral && <span>[{doc.peripheral}]</span>}
                    {doc.pageNumber && (
                      <span className="font-mono-data text-[var(--accent)]">
                        第 {doc.pageNumber} 页
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <article className="blueprint-card space-y-5 p-6 lg:col-span-7">
          {selectedDoc ? (
            <>
              <div className="border-b border-[var(--border-default)] pb-4">
                <h2 className="section-title m-0">{selectedDoc.title}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                  <span>出处：{selectedDoc.chapter}</span>
                  <span>来源：{selectedDoc.sourceRepo ?? "本地库"}</span>
                  <span>协议：{selectedDoc.license}</span>
                </div>
              </div>

              <MarkdownRenderer content={selectedDoc.content} />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4 text-[13px]">
                <div className="font-mono-data text-[var(--text-muted)]">
                  {selectedDoc.tags.map((t) => `#${t}`).join("  ")}
                </div>
                {selectedDoc.sourceUrl && (
                  <a
                    href={selectedDoc.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-[var(--accent)] underline"
                  >
                    <span>查看原仓库/官方文档</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              {/* 知识条目底部联动 1 道攻坚题，答对自动生成/更新 FSRS 卡片 */}
              {linkedDrill && (
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      本节联动攻坚题（答对自动生成 FSRS 记忆卡）
                    </span>
                    <span className="font-mono-data text-[12px] text-[var(--text-muted)]">
                      {linkedDrill.category}
                    </span>
                  </div>
                  <p className="m-0 text-[14px] leading-relaxed text-[var(--text-primary)]">
                    {linkedDrill.prompt}
                  </p>
                  <textarea
                    rows={2}
                    value={drillAnswer}
                    onChange={(e) => setDrillAnswer(e.target.value)}
                    placeholder="输入你的核心判断与工程要点..."
                    className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-[13.5px]"
                  />
                  {showDrillHint && (
                    <p className="m-0 border-l-2 border-[var(--accent)] pl-3 text-[13px] text-[var(--text-secondary)]">
                      提示：{linkedDrill.hint}
                    </p>
                  )}
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => setShowDrillHint((v) => !v)}
                      className="btn-ghost !py-1"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      <span>查看提示</span>
                    </button>
                    <button
                      onClick={handleSubmitLinkedDrill}
                      disabled={!drillAnswer.trim()}
                      className="btn-secondary"
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      <span>提交判卷并写入 FSRS</span>
                    </button>
                  </div>
                  {drillResult[selectedDoc.id] === "passed" && (
                    <div className="flex items-center gap-1.5 text-[13px] text-[var(--status-pass)]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>判卷通过！已为「{linkedDrill.nodeName}」生成/更新 FSRS 卡片并同步至能力画像。</span>
                    </div>
                  )}
                  {drillResult[selectedDoc.id] === "failed" && (
                    <div className="flex items-center gap-1.5 text-[13px] text-[var(--status-fail)]">
                      <XCircle className="h-4 w-4" />
                      <span>暂未命中关键要点，已记入 FSRS（Again）等待复训，可查看提示后重试。</span>
                    </div>
                  )}
                </div>
              )}

              {/* 知识文库条目底部联动同知识点嵌入刷题 */}
              {linkedExamQuestions.length > 0 && (
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                    <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)]">
                      <GraduationCap className="h-4 w-4 text-[var(--accent)]" />
                      同知识点嵌入刷题联动（即时判卷 · 写入 FSRS 与错题图谱）
                    </span>
                    <button
                      onClick={() =>
                        openExamWithFocus({
                          tab: "daily",
                          questionIds: linkedExamQuestions.map((q) => q.id),
                        })
                      }
                      className="btn-ghost !py-0.5 text-[12.5px] !text-[var(--accent)]"
                    >
                      <span>去嵌入刷题继续练</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="divide-y divide-[var(--border-subtle)]">
                    {linkedExamQuestions.map((q, qIdx) => {
                      const fb = quizFeedback[q.id];
                      return (
                        <div key={q.id} className="space-y-2.5 py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-muted)]">
                            <span className="font-mono-data font-semibold text-[var(--accent)]">
                              联动题 {qIdx + 1}
                            </span>
                            <span className="font-mono-data">{q.difficulty}</span>
                            <span>{q.knowledgeTag}</span>
                          </div>
                          <p className="m-0 text-[13.5px] font-medium leading-relaxed text-[var(--text-primary)]">
                            {q.stem}
                          </p>
                          <div className="grid grid-cols-1 gap-1.5">
                            {q.options.map((opt, oi) => {
                              const letter = (["A", "B", "C", "D"] as const)[oi];
                              const isRight = letter === q.answer;
                              const isPicked = fb?.selected === letter;
                              return (
                                <button
                                  key={letter}
                                  type="button"
                                  disabled={Boolean(fb)}
                                  onClick={() => {
                                    const res = submitExamAnswer({
                                      question: q,
                                      selected: letter,
                                      confidentBefore: false,
                                      elapsedSec: Math.max(
                                        3,
                                        (Date.now() - drillStartRef.current) / 1000
                                      ),
                                      mode: "knowledge",
                                    });
                                    setQuizFeedback((prev) => ({
                                      ...prev,
                                      [q.id]: {
                                        selected: letter,
                                        isCorrect: res.isCorrect,
                                        fsrsRating: res.fsrsRating,
                                      },
                                    }));
                                  }}
                                  style={{
                                    borderColor: fb
                                      ? isRight
                                        ? "var(--status-pass)"
                                        : isPicked
                                        ? "var(--status-fail)"
                                        : "var(--border-subtle)"
                                      : "var(--border-default)",
                                    backgroundColor: fb
                                      ? isRight
                                        ? "var(--status-pass-soft)"
                                        : isPicked
                                        ? "var(--status-fail-soft)"
                                        : "var(--bg-surface)"
                                      : "var(--bg-surface)",
                                  }}
                                  className={`flex w-full items-start gap-2 rounded-[var(--radius-xs)] border px-3 py-2 text-left text-[13px] ${
                                    fb ? "cursor-default" : "cursor-pointer hover:border-[var(--accent)]"
                                  }`}
                                >
                                  <span className="font-mono-data font-semibold">{letter}.</span>
                                  <span className="flex-1">{opt}</span>
                                </button>
                              );
                            })}
                          </div>
                          {fb && (
                            <div className="rounded-[var(--radius-xs)] bg-[var(--bg-subtle)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
                              <span
                                className="font-semibold"
                                style={{
                                  color: fb.isCorrect
                                    ? "var(--status-pass)"
                                    : "var(--status-fail)",
                                }}
                              >
                                {fb.isCorrect
                                  ? `答对！FSRS 评分 [${fb.fsrsRating}]`
                                  : `答错（正解 ${q.answer}）· 已记入错题图谱与 FSRS [Again]`}
                              </span>
                              <span className="mx-1.5">·</span>
                              <span>{q.explanation}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-[14px] text-[var(--text-muted)]">
              请选择左侧条目阅读原文
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
