import { useRef, useState } from "react";
import { Activity, CheckCircle2, HelpCircle, Terminal, XCircle } from "lucide-react";
import {
  CapabilityBarList,
  CapabilityTrendChart,
} from "@/components/charts/CapabilityBarList";
import { BASELINE_ASSESSMENT_DRILLS } from "@/data/seedData";
import { formatDueShort, getCardRetrievabilityPct } from "@/lib/fsrsEngine";
import { useAppStore } from "@/store/useAppStore";

export function CapabilityPage() {
  const snapshots = useAppStore((s) => s.capabilitySnapshots);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const reviewLogs = useAppStore((s) => s.reviewLogs);
  const drills = useAppStore((s) => s.drills);
  const submitDrillAnswer = useAppStore((s) => s.submitDrillAnswer);
  const completeBaselineAssessment = useAppStore((s) => s.completeBaselineAssessment);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showHint, setShowHint] = useState<Record<string, boolean>>({});
  const [activeDrillId, setActiveDrillId] = useState<string>(drills[0]?.id ?? "");
  const [selectedDim, setSelectedDim] = useState<string>("");
  const [takingBaseline, setTakingBaseline] = useState(false);
  const drillStartRef = useRef<number>(Date.now());

  const latest = snapshots[snapshots.length - 1];

  // 未测评态：严禁预置假分数，引导做一次 3 题摸底小测生成基线
  if (!latest) {
    const handleFinishBaseline = () => {
      const results: Record<string, boolean> = {};
      for (const d of BASELINE_ASSESSMENT_DRILLS) {
        const ans = (answers[d.id] ?? "").trim();
        let ok = false;
        try {
          ok = new RegExp(d.expectedPattern, "i").test(ans);
        } catch {
          ok = ans.length > 6;
        }
        results[d.id] = ok;
      }
      completeBaselineAssessment(results);
      setTakingBaseline(false);
    };

    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-4">
          <h1 className="page-title m-0">能力画像与攻坚</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">当前状态：未测评</p>
        </div>

        {!takingBaseline ? (
          <section className="blueprint-card flex flex-col items-start gap-4 p-8">
            <Activity className="h-6 w-6 text-[var(--accent)]" />
            <h2 className="section-title m-0">尚未生成能力基线</h2>
            <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
              完成一次 3 题嵌入式基础摸底测评（机器判卷），即可生成你的六维能力初始基线；后续随着项目推进与 Bug 复盘自动演化。
            </p>
            <button onClick={() => setTakingBaseline(true)} className="btn-primary">
              <Terminal className="h-4 w-4" />
              <span>开始摸底测评</span>
            </button>
          </section>
        ) : (
          <section className="blueprint-card space-y-6 p-5">
            <div className="border-b border-[var(--border-default)] pb-4">
              <h2 className="section-title m-0">嵌入式基础摸底测评（3 题 · 机器判卷）</h2>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                写出你的核心判断即可，系统根据关键词与规则判定并生成你的真实初始基线。
              </p>
            </div>

            <div className="divide-y divide-[var(--border-default)]">
              {BASELINE_ASSESSMENT_DRILLS.map((d, idx) => (
                <div key={d.id} className="space-y-3 py-5">
                  <div className="sub-title">
                    第 {idx + 1} 题 · {d.knowledgeNodeName}
                  </div>
                  <p className="text-[14px] text-[var(--text-primary)]">{d.prompt}</p>
                  <pre className="font-mono-data bg-[var(--bg-code)] p-3 text-[13px]">
                    {d.contextSnippet}
                  </pre>
                  <textarea
                    rows={2}
                    value={answers[d.id] ?? ""}
                    onChange={(e) =>
                      setAnswers((s) => ({ ...s, [d.id]: e.target.value }))
                    }
                    placeholder="输入你的判断与排查思路..."
                    className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[14px]"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 border-t border-[var(--border-default)] pt-4">
              <button onClick={() => setTakingBaseline(false)} className="btn-ghost">
                取消
              </button>
              <button onClick={handleFinishBaseline} className="btn-primary">
                提交并生成能力基线
              </button>
            </div>
          </section>
        )}
      </div>
    );
  }

  const validDims = latest.dimensions.filter((d) => d.score !== null);
  const avgScore =
    validDims.length > 0
      ? Math.round(
          validDims.reduce((a, b) => a + (b.score ?? 0), 0) / validDims.length
        )
      : 0;
  const activeDrill = drills.find((d) => d.id === activeDrillId) ?? drills[0];
  const visibleNodes = selectedDim
    ? knowledgeNodes.filter((n) => n.category === selectedDim)
    : knowledgeNodes;

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <div className="flex items-end justify-between border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">能力画像与攻坚</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            维度分 = 该维度 FSRS 知识卡平均保持率（点击维度可筛选下方知识卡与复习历史）
          </p>
        </div>
        <div className="font-mono-data text-[22px] font-semibold text-[var(--accent)]">
          {avgScore}%
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="blueprint-card p-5 lg:col-span-6">
          <h2 className="section-title mb-4 border-b border-[var(--border-default)] pb-3">
            六维平均保持率对比
          </h2>
          <CapabilityBarList
            dimensions={latest.dimensions}
            selectedDimension={selectedDim}
            onSelectDimension={(dim) =>
              setSelectedDim(selectedDim === dim ? "" : dim)
            }
          />
        </section>

        <section className="blueprint-card flex flex-col justify-between p-5 lg:col-span-6">
          <h2 className="section-title mb-3 border-b border-[var(--border-default)] pb-3">
            历史综合均分趋势
          </h2>
          <CapabilityTrendChart snapshots={snapshots} />
          <p className="mt-3 text-[13px] text-[var(--text-muted)]">
            由摸底测评、真实项目任务与 Bug 复盘持续更新
          </p>
        </section>
      </div>

      {activeDrill && (
        <section className="blueprint-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
            <h2 className="section-title m-0">薄弱点机器判卷练习</h2>
            <div className="flex flex-wrap gap-2">
              {drills.slice(0, 4).map((d, idx) => (
                <button
                  key={d.id}
                  onClick={() => {
                    setActiveDrillId(d.id);
                    drillStartRef.current = Date.now();
                  }}
                  className={
                    activeDrill.id === d.id
                      ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                      : "btn-ghost"
                  }
                >
                  练习 {idx + 1}：{d.knowledgeNodeName}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
              <span className="font-mono-data">{activeDrill.manualRef}</span>
              <span
                className="font-mono-data"
                style={{
                  color:
                    activeDrill.status === "passed"
                      ? "var(--status-pass)"
                      : activeDrill.status === "failed"
                      ? "var(--status-fail)"
                      : "var(--text-muted)",
                }}
              >
                {activeDrill.status === "passed"
                  ? "已通过"
                  : activeDrill.status === "failed"
                  ? "未通过"
                  : "待作答"}
              </span>
            </div>

            <p className="text-[15px] font-medium leading-relaxed">{activeDrill.prompt}</p>
            <pre className="font-mono-data overflow-x-auto bg-[var(--bg-code)] p-4 text-[13px]">
              {activeDrill.contextSnippet}
            </pre>

            <textarea
              rows={3}
              value={answers[activeDrill.id] ?? activeDrill.lastSubmission ?? ""}
              onChange={(e) =>
                setAnswers((s) => ({ ...s, [activeDrill.id]: e.target.value }))
              }
              placeholder="输入你的判断、计算过程或修复要点..."
              className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[14px]"
            />

            {showHint[activeDrill.id] && (
              <p className="border-l-2 border-[var(--border-strong)] pl-3 text-[13px] text-[var(--text-secondary)]">
                提示：{activeDrill.hint}
              </p>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                onClick={() =>
                  setShowHint((s) => ({ ...s, [activeDrill.id]: !s[activeDrill.id] }))
                }
                className="btn-ghost"
              >
                <HelpCircle className="h-4 w-4" />
                <span>查看手册提示</span>
              </button>

              <button
                onClick={() => {
                  const elapsedSec = (Date.now() - drillStartRef.current) / 1000;
                  submitDrillAnswer(
                    activeDrill.id,
                    answers[activeDrill.id] ?? activeDrill.lastSubmission ?? "",
                    elapsedSec
                  );
                }}
                className="btn-primary"
              >
                <Terminal className="h-4 w-4" />
                <span>提交并机器判卷</span>
              </button>
            </div>

            {activeDrill.status === "passed" && (
              <div className="flex items-center gap-2 text-[14px] text-[var(--status-pass)]">
                <CheckCircle2 className="h-4 w-4" />
                <span>判定通过，已自动回写能力画像。</span>
              </div>
            )}
            {activeDrill.status === "failed" && (
              <div className="flex items-center gap-2 text-[14px] text-[var(--status-fail)]">
                <XCircle className="h-4 w-4" />
                <span>未命中核心要点，建议查看手册提示后再试。</span>
              </div>
            )}
          </div>
        </section>
      )}
      {/* FSRS 知识卡明细与复习历史（review_log） */}
      {visibleNodes.length > 0 && (
        <section className="blueprint-card space-y-4 p-5">
          <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
            <h2 className="section-title m-0">
              FSRS 知识卡调度状态{selectedDim ? ` · ${selectedDim}` : ""}
            </h2>
            {selectedDim && (
              <button onClick={() => setSelectedDim("")} className="btn-ghost">
                显示全部维度
              </button>
            )}
          </div>
          <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
            {visibleNodes.map((n) => {
              const r = getCardRetrievabilityPct(n.fsrs);
              const nodeLogs = reviewLogs.filter((l) => l.nodeId === n.id).slice(0, 3);
              return (
                <div key={n.id} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {n.name}{" "}
                      <span className="font-normal text-[13px] text-[var(--text-muted)]">
                        ({n.category})
                      </span>
                    </span>
                    <span className="font-mono-data text-[13px] text-[var(--text-secondary)]">
                      保持率 {r}% · 稳定度 {n.fsrs.stability}d · 难度 {n.fsrs.difficulty} · 到期{" "}
                      {formatDueShort(n.fsrs.dueDate)} · 复习 {n.fsrs.reps} / 遗忘 {n.fsrs.lapses}
                    </span>
                  </div>
                  {nodeLogs.length > 0 && (
                    <div className="mt-2 font-mono-data text-[13px] text-[var(--text-muted)]">
                      最近评分：
                      {nodeLogs
                        .map((l) => `${l.timestamp.slice(5, 16)} [${l.rating}/${l.source}]`)
                        .join(" · ")}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
