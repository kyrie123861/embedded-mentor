import { useMemo, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { CheckCircle2, GitFork, Plus } from "lucide-react";
import { formatDueShort, getCardRetrievabilityPct } from "@/lib/fsrsEngine";
import { isHighConfidenceBlindSpot } from "@/lib/recommender";
import { useAppStore } from "@/store/useAppStore";
import type { BugRecord, KnowledgeNode, MasteryLevel } from "@/types/models";

const MASTERY_LABELS: Record<MasteryLevel, { label: string; colorVar: string }> = {
  attention: { label: "需关注", colorVar: "var(--mastery-attention)" },
  unstable: { label: "不稳", colorVar: "var(--mastery-unstable)" },
  unpracticed: { label: "未练习", colorVar: "var(--mastery-unpracticed)" },
  learning: { label: "学习中", colorVar: "var(--mastery-learning)" },
  mastered: { label: "已掌握", colorVar: "var(--mastery-mastered)" },
};

function KnowledgeCustomNode({ data }: NodeProps) {
  const kn = data.node as KnowledgeNode;
  const blind = isHighConfidenceBlindSpot(kn);
  const meta = MASTERY_LABELS[kn.masteryLevel];

  return (
    <div
      className="min-w-[205px] rounded-[var(--radius-sm)] border bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px]"
      style={{
        borderColor: blind ? "var(--accent)" : meta.colorVar,
        borderWidth: blind ? 2 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-center justify-between gap-2 font-mono-data text-[13px]">
        <span style={{ color: meta.colorVar }}>{meta.label}</span>
        <span className="text-[var(--text-muted)]">{kn.masteryScore}分</span>
      </div>
      <div className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">{kn.name}</div>
      {blind && <div className="mt-1 text-[13px] text-[var(--accent)]">高置信盲区</div>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function BugCustomNode({ data }: NodeProps) {
  const bug = data.bug as BugRecord;
  const resolved = bug.status === "resolved";
  return (
    <div
      className="min-w-[220px] max-w-[250px] rounded-[var(--radius-xs)] border bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[13px]"
      style={{
        borderColor: resolved ? "var(--status-pass)" : "var(--status-fail)",
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-center justify-between font-mono-data text-[13px]">
        <span style={{ color: resolved ? "var(--status-pass)" : "var(--status-fail)" }}>
          {resolved ? "已解决" : "未解决"}
        </span>
        <span>×{bug.recurrenceCount}</span>
      </div>
      <div className="mt-1 line-clamp-2 text-[14px] font-medium text-[var(--text-primary)]">
        {bug.title}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const NODE_TYPES = {
  knowledge: KnowledgeCustomNode,
  bug: BugCustomNode,
};

export function BugGraphPage() {
  const bugs = useAppStore((s) => s.bugs);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const addBug = useAppStore((s) => s.addBug);
  const updateBugStatus = useAppStore((s) => s.updateBugStatus);
  const updateKnowledgeConfidence = useAppStore((s) => s.updateKnowledgeConfidence);
  const activeProjectId = useAppStore((s) => s.activeProjectId);

  const [filter, setFilter] = useState<"all" | "open" | "frequent" | "blind">("all");
  const [selectedId, setSelectedId] = useState<string | null>(bugs[0]?.id ?? null);
  const [showAddBug, setShowAddBug] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formSymptom, setFormSymptom] = useState("");
  const [formRootCause, setFormRootCause] = useState("");
  const [formNodeId, setFormNodeId] = useState(knowledgeNodes[0]?.id ?? "kn-dma");

  const blindSpots = useMemo(
    () => knowledgeNodes.filter(isHighConfidenceBlindSpot),
    [knowledgeNodes]
  );

  const { nodes, edges } = useMemo(() => {
    const filteredBugs = bugs.filter((b) => {
      if (filter === "open") return b.status !== "resolved";
      if (filter === "frequent") return b.recurrenceCount >= 2;
      if (filter === "blind") {
        return b.knowledgeNodeIds.some((id) => blindSpots.some((bs) => bs.id === id));
      }
      return true;
    });

    const filteredKnowledge = filter === "blind" ? blindSpots : knowledgeNodes;

    const flowNodes: Node[] = [];
    const flowEdges: Edge[] = [];

    filteredBugs.forEach((b, idx) => {
      flowNodes.push({
        id: b.id,
        type: "bug",
        position: { x: 24, y: 24 + idx * 130 },
        data: { bug: b },
      });
      b.knowledgeNodeIds.forEach((knId) => {
        if (filteredKnowledge.some((n) => n.id === knId)) {
          flowEdges.push({
            id: `e-${b.id}-${knId}`,
            source: b.id,
            target: knId,
            animated: b.status !== "resolved",
            style: { stroke: "var(--accent)", strokeWidth: 1.5 },
          });
        }
      });
    });

    filteredKnowledge.forEach((kn, idx) => {
      const col = Math.floor(idx / 4);
      const row = idx % 4;
      flowNodes.push({
        id: kn.id,
        type: "knowledge",
        position: { x: 340 + col * 280, y: 24 + row * 125 },
        data: { node: kn },
      });
      kn.prerequisites.forEach((preId) => {
        if (filteredKnowledge.some((n) => n.id === preId)) {
          flowEdges.push({
            id: `pre-${preId}-${kn.id}`,
            source: preId,
            target: kn.id,
            style: { stroke: "var(--border-strong)", strokeDasharray: "4 3" },
          });
        }
      });
    });

    return { nodes: flowNodes, edges: flowEdges };
  }, [bugs, knowledgeNodes, filter, blindSpots]);

  const selectedBug = bugs.find((b) => b.id === selectedId);
  const selectedKn = knowledgeNodes.find((n) => n.id === selectedId);

  const handleManualAddBug = () => {
    if (!formTitle.trim()) return;
    const created = addBug({
      projectId: activeProjectId,
      title: formTitle.trim(),
      symptom: formSymptom.trim() || "手动补录现象",
      logEvidence: "手动录入",
      rootCause: formRootCause.trim() || "待验证根因",
      solution: "待补充修复方案",
      status: "open",
      recurrenceCount: 1,
      knowledgeNodeIds: [formNodeId],
    });
    setSelectedId(created.id);
    setFormTitle("");
    setFormSymptom("");
    setFormRootCause("");
    setShowAddBug(false);
  };

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      {/* 标题与筛选：全页唯一橙色主按钮「手动补录 Bug」 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">Bug 图谱</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            {blindSpots.length > 0
              ? `高置信盲区置顶：${blindSpots.map((b) => b.name).join("、")}`
              : "点击画布节点查看 Bug 根因与知识点掌握度"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "全部"],
              ["open", "未解决"],
              ["frequent", "高频"],
              ["blind", `盲区 (${blindSpots.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={
                filter === id
                  ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                  : "btn-ghost"
              }
            >
              {label}
            </button>
          ))}
          <button onClick={() => setShowAddBug(!showAddBug)} className="btn-primary">
            <Plus className="h-4 w-4" />
            <span>手动补录 Bug</span>
          </button>
        </div>
      </div>

      {/* 手动补录表单 */}
      {showAddBug && (
        <section className="blueprint-card grid grid-cols-1 gap-3 p-5 md:grid-cols-4">
          <input
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="Bug 标题"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
          />
          <input
            value={formSymptom}
            onChange={(e) => setFormSymptom(e.target.value)}
            placeholder="现象与日志表现"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
          />
          <input
            value={formRootCause}
            onChange={(e) => setFormRootCause(e.target.value)}
            placeholder="根因分析"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
          />
          <div className="flex gap-2">
            <select
              value={formNodeId}
              onChange={(e) => setFormNodeId(e.target.value)}
              className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
            >
              {knowledgeNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
            <button onClick={handleManualAddBug} className="btn-secondary">
              入库
            </button>
          </div>
        </section>
      )}

      {/* 画布 + 详情两栏（无节点时显示引导空态） */}
      {nodes.length === 0 ? (
        <section className="blueprint-card flex flex-col items-start gap-4 p-8">
          <GitFork className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">还没有 Bug 图谱节点</h2>
          <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
            跑一次日志判定，或手动录入一条排障记录，第一个 Bug 节点与关联知识点会出现在这里。
          </p>
          <button onClick={() => setShowAddBug(true)} className="btn-secondary">
            <Plus className="h-4 w-4" />
            <span>手动补录第一条 Bug</span>
          </button>
        </section>
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="blueprint-card h-[540px] overflow-hidden lg:col-span-8">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            fitView
          >
            <Background color="var(--border-default)" gap={28} size={1} />
            <Controls />
          </ReactFlow>
        </div>

        <aside className="blueprint-card flex flex-col justify-between p-5 lg:col-span-4">
          {selectedBug ? (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-default)] pb-3">
                <h2 className="section-title m-0">{selectedBug.title}</h2>
                <div className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
                  复现 ×{selectedBug.recurrenceCount} ·{" "}
                  {selectedBug.status === "resolved" ? "已解决" : "未解决"}
                </div>
              </div>
              <div className="space-y-3 text-[14px]">
                <div>
                  <div className="text-[13px] text-[var(--text-muted)]">现象</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{selectedBug.symptom}</p>
                </div>
                <div>
                  <div className="text-[13px] text-[var(--text-muted)]">根因</div>
                  <p className="mt-0.5 text-[var(--text-primary)]">{selectedBug.rootCause}</p>
                </div>
                <div>
                  <div className="text-[13px] text-[var(--text-muted)]">解法</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{selectedBug.solution}</p>
                </div>
              </div>
              <button
                onClick={() =>
                  updateBugStatus(
                    selectedBug.id,
                    selectedBug.status === "resolved" ? "open" : "resolved"
                  )
                }
                className="btn-secondary w-full"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {selectedBug.status === "resolved" ? "重新标为未解决" : "标记已解决"}
                </span>
              </button>
            </div>
          ) : selectedKn ? (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-default)] pb-3">
                <h2 className="section-title m-0">{selectedKn.name}</h2>
                <div className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
                  保持率 {getCardRetrievabilityPct(selectedKn.fsrs)}% · 稳定度 {selectedKn.fsrs.stability}d · 到期{" "}
                  {formatDueShort(selectedKn.fsrs.dueDate)}
                </div>
                <div className="mt-1 font-mono-data text-[13px] text-[var(--text-muted)]">
                  难度 {selectedKn.fsrs.difficulty} · 复习 {selectedKn.fsrs.reps} / 遗忘 {selectedKn.fsrs.lapses} · Bug {selectedKn.bugCount} 次
                </div>
              </div>
              <div>
                <div className="mb-2 text-[13px] text-[var(--text-muted)]">
                  自评把握度（1~5）
                </div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((lv) => (
                    <button
                      key={lv}
                      onClick={() => updateKnowledgeConfidence(selectedKn.id, lv)}
                      className={`h-9 flex-1 cursor-pointer rounded-[var(--radius-xs)] border font-mono-data text-[14px] ${
                        selectedKn.selfConfidence === lv
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-default)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      {lv}
                    </button>
                  ))}
                </div>
              </div>
              {selectedKn.manualChapter && (
                <div className="font-mono-data text-[13px] text-[var(--accent)]">
                  手册：{selectedKn.manualChapter}
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-[14px] text-[var(--text-muted)]">
              点击画布节点查看详情
            </div>
          )}

          {/* 五档图例 */}
          <div className="mt-5 flex flex-wrap gap-3 border-t border-[var(--border-default)] pt-4 text-[13px] text-[var(--text-secondary)]">
            {Object.entries(MASTERY_LABELS).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: v.colorVar }} />
                <span>{v.label}</span>
              </span>
            ))}
          </div>
        </aside>
      </div>
      )}
    </div>
  );
}
