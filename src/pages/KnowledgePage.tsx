import { useMemo, useState } from "react";
import { ExternalLink, Plus, RefreshCw, Search } from "lucide-react";
import { hybridSearchKnowledge } from "@/lib/rag";
import { useAppStore } from "@/store/useAppStore";
import type { KnowledgeDoc } from "@/types/models";

export function KnowledgePage() {
  const knowledgeDocs = useAppStore((s) => s.knowledgeDocs);
  const addPersonalDoc = useAppStore((s) => s.addPersonalDoc);
  const syncPublicKnowledge = useAppStore((s) => s.syncPublicKnowledge);
  const kbVersion = useAppStore((s) => s.kbVersion);
  const kbLastSyncAt = useAppStore((s) => s.kbLastSyncAt);

  const [layerFilter, setLayerFilter] = useState<"all" | KnowledgeDoc["layer"]>("all");
  const [query, setQuery] = useState("");
  const [selectedDocId, setSelectedDocId] = useState<string>(knowledgeDocs[0]?.id ?? "");
  const [showImport, setShowImport] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newChapter, setNewChapter] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newContent, setNewContent] = useState("");

  const filteredDocs = useMemo(() => {
    const base =
      layerFilter === "all"
        ? knowledgeDocs
        : knowledgeDocs.filter((d) => d.layer === layerFilter);
    if (!query.trim()) return base;
    return hybridSearchKnowledge(query, base, 20).map((h) => h.doc);
  }, [knowledgeDocs, layerFilter, query]);

  const selectedDoc =
    filteredDocs.find((d) => d.id === selectedDocId) ?? filteredDocs[0] ?? null;

  const handleAddPersonal = () => {
    if (!newTitle.trim() || !newContent.trim()) return;
    addPersonalDoc({
      title: newTitle.trim(),
      layer: "personal",
      category: "个人笔记",
      chapter: newChapter.trim() || "本地导入资料",
      content: newContent.trim(),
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

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      {/* 标题栏：全页唯一橙色主按钮 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">嵌入式知识库</h1>
          <p className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
            公共库 v{kbVersion} · 同步于 {kbLastSyncAt} · 全本地离线检索
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button onClick={syncPublicKnowledge} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            <span>增量同步</span>
          </button>
          <button onClick={() => setShowImport(!showImport)} className="btn-primary">
            <Plus className="h-4 w-4" />
            <span>导入个人资料</span>
          </button>
        </div>
      </div>

      {/* 导入表单 */}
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
              placeholder="出处章节（如 RM0008 §14.3）"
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

      {/* 检索栏与分类 */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="检索 HardFault、CFSR、DMA、I2C 死锁、ROS2 TF..."
            className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-[14px]"
          />
        </div>
        {(
          [
            ["all", "全部"],
            ["public", "公共种子库"],
            ["manual-index", "厂商手册索引"],
            ["personal", "个人知识层"],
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

      {/* 左右分栏：列表无嵌套小盒，纯分隔线 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="blueprint-card max-h-[540px] divide-y divide-[var(--border-subtle)] overflow-y-auto px-4 lg:col-span-5">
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
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`w-full cursor-pointer py-3.5 text-left transition-colors ${
                    active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  <div className="text-[15px] font-semibold">{doc.title}</div>
                  <div className="mt-1 truncate font-mono-data text-[13px] text-[var(--text-secondary)]">
                    {doc.category} · {doc.chapter}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <article className="blueprint-card p-5 lg:col-span-7">
          {selectedDoc ? (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-default)] pb-4">
                <h2 className="section-title m-0">{selectedDoc.title}</h2>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono-data text-[13px] text-[var(--text-secondary)]">
                  <span>{selectedDoc.chapter}</span>
                  <span>{selectedDoc.license}</span>
                </div>
              </div>

              <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                {selectedDoc.content}
              </div>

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
                    <span>厂商官方入口</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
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
