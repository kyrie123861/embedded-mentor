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
import { CheckCircle2, Code2, GitFork, GraduationCap, Plus, ShieldAlert } from "lucide-react";
import { formatDueShort, getCardRetrievabilityPct } from "@/lib/fsrsEngine";
import { isHighConfidenceBlindSpot } from "@/lib/recommender";
import { useAppStore } from "@/store/useAppStore";
import type {
  BugRecord,
  KnowledgeNode,
  MasteryLevel,
  WrongQuestionRecord,
} from "@/types/models";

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
        borderColor: blind ? "var(--status-fail)" : meta.colorVar,
        borderWidth: blind ? 2 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-center justify-between gap-2 font-mono-data text-[13px]">
        <span style={{ color: meta.colorVar }}>{meta.label}</span>
        <span className="text-[var(--text-muted)]">{kn.masteryScore}%</span>
      </div>
      <div className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">{kn.name}</div>
      {blind && <div className="mt-1 text-[12.5px] font-medium text-[var(--status-fail)]">高置信盲区置顶</div>}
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
      <div className="flex items-center justify-between font-mono-data text-[12.5px]">
        <span style={{ color: resolved ? "var(--status-pass)" : "var(--status-fail)" }}>
          硬件 Bug · {resolved ? "已解决" : "未解决"}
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

function WrongQuestionCustomNode({ data }: NodeProps) {
  const wq = data.wrong as WrongQuestionRecord;
  const resolved = wq.status === "resolved";
  return (
    <div
      className="min-w-[225px] max-w-[260px] rounded-[var(--radius-xs)] border bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px]"
      style={{
        borderColor: resolved
          ? "var(--status-pass)"
          : wq.highConfidenceMistake
          ? "var(--status-fail)"
          : "var(--status-warn)",
        borderWidth: wq.highConfidenceMistake && !resolved ? 2 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-center justify-between gap-2 font-mono-data text-[12px]">
        <span
          style={{
            color: resolved
              ? "var(--status-pass)"
              : wq.highConfidenceMistake
              ? "var(--status-fail)"
              : "var(--status-warn)",
          }}
        >
          {wq.highConfidenceMistake && !resolved
            ? "高置信盲区错题"
            : resolved
            ? "刷题错题 · 已攻克"
            : `刷题错题 · ${wq.difficulty}`}
        </span>
        <span>×{wq.recurrenceCount}</span>
      </div>
      <div className="mt-1 line-clamp-2 text-[13.5px] font-medium text-[var(--text-primary)]">
        {wq.questionStem}
      </div>
      <div className="mt-1 truncate text-[12px] text-[var(--text-secondary)]">
        错因：{wq.wrongReason}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const NODE_TYPES = {
  knowledge: KnowledgeCustomNode,
  bug: BugCustomNode,
  wrong: WrongQuestionCustomNode,
};

export function BugGraphPage() {
  const bugs = useAppStore((s) => s.bugs);
  const wrongQuestions = useAppStore((s) => s.wrongQuestions);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const addBug = useAppStore((s) => s.addBug);
  const updateBugStatus = useAppStore((s) => s.updateBugStatus);
  const updateWrongQuestion = useAppStore((s) => s.updateWrongQuestion);
  const updateKnowledgeConfidence = useAppStore((s) => s.updateKnowledgeConfidence);
  const openExamWithFocus = useAppStore((s) => s.openExamWithFocus);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const activeProjectId = useAppStore((s) => s.activeProjectId);

  const [filter, setFilter] = useState<"all" | "bugs" | "wrong" | "open" | "frequent" | "blind">("all");
  const [selectedId, setSelectedId] = useState<string | null>(
    wrongQuestions[0]?.id ?? bugs[0]?.id ?? null
  );
  const [showAddBug, setShowAddBug] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formSymptom, setFormSymptom] = useState("");
  const [formRootCause, setFormRootCause] = useState("");
  const [formNodeId, setFormNodeId] = useState(knowledgeNodes[0]?.id ?? "kn-dma");
  const [reasonDraft, setReasonDraft] = useState("");
  const [editingReason, setEditingReason] = useState(false);

  const blindSpots = useMemo(
    () => knowledgeNodes.filter(isHighConfidenceBlindSpot),
    [knowledgeNodes]
  );
  const highConfWrongCount = useMemo(
    () => wrongQuestions.filter((w) => w.status === "open" && w.highConfidenceMistake).length,
    [wrongQuestions]
  );

  const { nodes, edges } = useMemo(() => {
    const filteredBugs =
      filter === "wrong"
        ? []
        : bugs.filter((b) => {
            if (filter === "open") return b.status !== "resolved";
            if (filter === "frequent") return b.recurrenceCount >= 2;
            if (filter === "blind") {
              return b.knowledgeNodeIds.some((id) => blindSpots.some((bs) => bs.id === id));
            }
            return true;
          });

    const filteredWrongs =
      filter === "bugs"
        ? []
        : [...wrongQuestions]
            .filter((w) => {
              if (filter === "open") return w.status !== "resolved";
              if (filter === "frequent") return w.recurrenceCount >= 2;
              if (filter === "blind") {
                return (
                  w.highConfidenceMistake ||
                  blindSpots.some((bs) => bs.id === w.knowledgeNodeId)
                );
              }
              return true;
            })
            // 高置信盲区错题排在最顶部
            .sort((a, b) => {
              if (a.highConfidenceMistake !== b.highConfidenceMistake) {
                return a.highConfidenceMistake ? -1 : 1;
              }
              return b.recurrenceCount - a.recurrenceCount;
            });

    const filteredKnowledge =
      filter === "blind"
        ? knowledgeNodes.filter(
            (n) =>
              isHighConfidenceBlindSpot(n) ||
              filteredWrongs.some((w) => w.knowledgeNodeId === n.id)
          )
        : filter === "wrong"
        ? knowledgeNodes.filter((n) =>
            filteredWrongs.some((w) => w.knowledgeNodeId === n.id)
          )
        : knowledgeNodes;

    const flowNodes: Node[] = [];
    const flowEdges: Edge[] = [];
    let leftIdx = 0;

    // 优先排高置信盲区错题节点，再排普通错题与硬件 Bug 节点
    filteredWrongs.forEach((w) => {
      flowNodes.push({
        id: w.id,
        type: "wrong",
        position: { x: 24, y: 24 + leftIdx * 142 },
        data: { wrong: w },
      });
      leftIdx++;
      if (filteredKnowledge.some((n) => n.id === w.knowledgeNodeId)) {
        flowEdges.push({
          id: `ew-${w.id}-${w.knowledgeNodeId}`,
          source: w.id,
          target: w.knowledgeNodeId,
          animated: w.status !== "resolved",
          style: {
            stroke: w.highConfidenceMistake ? "var(--status-fail)" : "var(--status-warn)",
            strokeWidth: w.highConfidenceMistake ? 2 : 1.5,
          },
        });
      }
    });

    filteredBugs.forEach((b) => {
      flowNodes.push({
        id: b.id,
        type: "bug",
        position: { x: 24, y: 24 + leftIdx * 142 },
        data: { bug: b },
      });
      leftIdx++;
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
      const col = Math.floor(idx / 5);
      const row = idx % 5;
      flowNodes.push({
        id: kn.id,
        type: "knowledge",
        position: { x: 350 + col * 270, y: 24 + row * 125 },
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
  }, [bugs, wrongQuestions, knowledgeNodes, filter, blindSpots]);

  const selectedBug = bugs.find((b) => b.id === selectedId);
  const selectedWrong = wrongQuestions.find((w) => w.id === selectedId);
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
    <div className="mx-auto max-w-[1080px] space-y-5">
      {/* 标题与筛选 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">错题图谱</h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            {blindSpots.length > 0 || highConfWrongCount > 0
              ? `高置信盲区置顶：${Array.from(
                  new Set([
                    ...wrongQuestions
                      .filter((w) => w.status === "open" && w.highConfidenceMistake)
                      .map((w) => w.knowledgeTag),
                    ...blindSpots.map((b) => b.name),
                  ])
                )
                  .slice(0, 4)
                  .join("、")}`
              : "统一沉淀硬件排障 Bug 与嵌入刷题错题（知识点节点 + 错因 + 复现次数 + FSRS 掌握度）"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `全部 (${bugs.length + wrongQuestions.length})`],
              ["wrong", `刷题错题 (${wrongQuestions.length})`],
              ["bugs", `硬件 Bug (${bugs.length})`],
              ["open", "未攻克"],
              ["frequent", "高频 ×2+"],
              ["blind", `盲区 (${Math.max(blindSpots.length, highConfWrongCount)})`],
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
            <span>补录 Bug</span>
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

      {/* 画布 + 详情两栏 */}
      {nodes.length === 0 ? (
        <section className="blueprint-card flex flex-col items-start gap-4 p-8">
          <GitFork className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">还没有 Bug 或错题图谱节点</h2>
          <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
            在「嵌入刷题」答错题目、或在「项目陪跑」跑一次串口日志判定后，错题/Bug 节点与对应 FSRS 知识点会自动连线出现在这里。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => openExamWithFocus({ tab: "daily" })}
              className="btn-primary"
            >
              <GraduationCap className="h-4 w-4" />
              <span>去嵌入刷题</span>
            </button>
            <button onClick={() => setShowAddBug(true)} className="btn-secondary">
              <Plus className="h-4 w-4" />
              <span>手动补录 Bug</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="blueprint-card h-[560px] overflow-hidden lg:col-span-8">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              onNodeClick={(_, n) => {
                setSelectedId(n.id);
                setEditingReason(false);
              }}
              fitView
            >
              <Background color="var(--border-default)" gap={28} size={1} />
              <Controls />
            </ReactFlow>
          </div>

          <aside className="blueprint-card flex flex-col justify-between p-5 lg:col-span-4">
            {selectedWrong ? (
              <div className="space-y-4">
                <div className="border-b border-[var(--border-default)] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-data text-[12px] text-[var(--status-warn)]">
                      刷题错题 · {selectedWrong.difficulty}
                    </span>
                    {selectedWrong.highConfidenceMistake && (
                      <span className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--status-fail-soft)] px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--status-fail)]">
                        <ShieldAlert className="h-3 w-3" />
                        高置信盲区
                      </span>
                    )}
                  </div>
                  <h2 className="section-title mt-1 mb-0">{selectedWrong.knowledgeTag}</h2>
                  <div className="mt-1 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                    复现 ×{selectedWrong.recurrenceCount} · 误选 {selectedWrong.lastWrongAnswer} / 正解{" "}
                    {selectedWrong.correctAnswer} ·{" "}
                    {selectedWrong.status === "resolved" ? "已攻克" : "未攻克"}
                  </div>
                </div>

                <div className="space-y-3 text-[13.5px]">
                  <div>
                    <div className="text-[12.5px] text-[var(--text-muted)]">原题干</div>
                    <p className="mt-0.5 mb-0 text-[var(--text-primary)]">
                      {selectedWrong.questionStem}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12.5px] text-[var(--text-muted)]">
                      <span>错因归档</span>
                      {!editingReason && (
                        <button
                          onClick={() => {
                            setReasonDraft(selectedWrong.wrongReason);
                            setEditingReason(true);
                          }}
                          className="btn-ghost !py-0 !px-1 text-[12px]"
                        >
                          编辑
                        </button>
                      )}
                    </div>
                    {editingReason ? (
                      <div className="mt-1 space-y-2">
                        <textarea
                          rows={2}
                          value={reasonDraft}
                          onChange={(e) => setReasonDraft(e.target.value)}
                          className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 text-[13px]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setEditingReason(false)}
                            className="btn-ghost !py-0.5"
                          >
                            取消
                          </button>
                          <button
                            onClick={() => {
                              updateWrongQuestion(selectedWrong.id, {
                                wrongReason: reasonDraft.trim() || selectedWrong.wrongReason,
                              });
                              setEditingReason(false);
                            }}
                            className="btn-primary !py-0.5"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-0.5 mb-0 text-[var(--text-secondary)]">
                        {selectedWrong.wrongReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    onClick={() =>
                      openExamWithFocus({
                        tab: "daily",
                        questionIds: [selectedWrong.questionId],
                      })
                    }
                    className="btn-primary w-full"
                  >
                    <GraduationCap className="h-4 w-4" />
                    <span>立即重练此错题</span>
                  </button>
                  {selectedWrong.linkedDrillId && (
                    <button
                      onClick={() => setActivePage("capability")}
                      className="btn-secondary w-full"
                    >
                      <Code2 className="h-4 w-4" />
                      <span>去做联动的工程源码攻坚题</span>
                    </button>
                  )}
                  <button
                    onClick={() =>
                      updateWrongQuestion(selectedWrong.id, {
                        status: selectedWrong.status === "resolved" ? "open" : "resolved",
                      })
                    }
                    className="btn-secondary w-full"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {selectedWrong.status === "resolved"
                        ? "重新标为未攻克"
                        : "标为已攻克（FSRS 评 Good）"}
                    </span>
                  </button>
                </div>
              </div>
            ) : selectedBug ? (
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
                    保持率 {getCardRetrievabilityPct(selectedKn.fsrs)}% · 稳定度{" "}
                    {selectedKn.fsrs.stability}d · 到期 {formatDueShort(selectedKn.fsrs.dueDate)}
                  </div>
                  <div className="mt-1 font-mono-data text-[13px] text-[var(--text-muted)]">
                    难度 {selectedKn.fsrs.difficulty} · 复习 {selectedKn.fsrs.reps} / 遗忘{" "}
                    {selectedKn.fsrs.lapses} · 错题/Bug {selectedKn.bugCount} 次
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-[13px] text-[var(--text-muted)]">
                    自评把握度（1~5，≥4 且低保持率将置顶为高置信盲区）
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
                    来源：{selectedKn.manualChapter}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-16 text-center text-[14px] text-[var(--text-muted)]">
                点击画布节点查看错题详情、硬件 Bug 或 FSRS 知识卡
              </div>
            )}

            {/* 五档图例 */}
            <div className="mt-5 flex flex-wrap gap-3 border-t border-[var(--border-default)] pt-4 text-[13px] text-[var(--text-secondary)]">
              {Object.entries(MASTERY_LABELS).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5"
                    style={{ backgroundColor: v.colorVar }}
                  />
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
