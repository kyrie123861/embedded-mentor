import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  GitFork,
  KeyRound,
  Lock,
  Send,
  Sparkles,
  Unlock,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/common/MarkdownRenderer";
import { resolveEffectiveProvider, resolveExpertForPrompt } from "@/lib/expertRouter";
import { askExpertAgent, EXPERT_META } from "@/lib/llm";
import { useAppStore } from "@/store/useAppStore";
import type { ExpertRole } from "@/types/models";

const EXPERT_ROLES: ExpertRole[] = ["hardware", "firmware", "linux-ros", "testing"];

const EXPERT_BADGE_STYLE: Record<
  ExpertRole,
  { short: string; mention: string; colorVar: string; softVar: string }
> = {
  hardware: {
    short: "硬件专家",
    mention: "@硬件",
    colorVar: "var(--status-warn)",
    softVar: "var(--status-warn-soft)",
  },
  firmware: {
    short: "固件专家",
    mention: "@固件",
    colorVar: "var(--accent)",
    softVar: "var(--accent-soft)",
  },
  "linux-ros": {
    short: "Linux-ROS 专家",
    mention: "@Linux",
    colorVar: "var(--status-pass)",
    softVar: "var(--status-pass-soft)",
  },
  testing: {
    short: "测试验证专家",
    mention: "@测试",
    colorVar: "var(--text-primary)",
    softVar: "var(--bg-subtle)",
  },
};

function routeSourceLabel(source?: "auto" | "mention" | "locked"): string {
  switch (source) {
    case "mention":
      return "@指定";
    case "locked":
      return "已锁定";
    default:
      return "自动路由";
  }
}

export function ExpertsPage() {
  const messages = useAppStore((s) => s.messages);
  const addChatMessage = useAppStore((s) => s.addChatMessage);
  const confirmMessageUnderstanding = useAppStore((s) => s.confirmMessageUnderstanding);
  const markMessageSavedToGraph = useAppStore((s) => s.markMessageSavedToGraph);
  const addBug = useAppStore((s) => s.addBug);
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const devices = useAppStore((s) => s.devices);
  const bugs = useAppStore((s) => s.bugs);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const knowledgeDocs = useAppStore((s) => s.knowledgeDocs);
  const providers = useAppStore((s) => s.providers);
  const expertModelOverrides = useAppStore((s) => s.expertModelOverrides);
  const recordTokenUsage = useAppStore((s) => s.recordTokenUsage);
  const activeEditorFile = useAppStore((s) => s.activeEditorFile);
  const activeEditorSnippet = useAppStore((s) => s.activeEditorSnippet);
  const recentBuildOutput = useAppStore((s) => s.recentBuildOutput);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const enableLocalOllama = useAppStore((s) => s.enableLocalOllama);

  // 默认单对话框自动路由（lockedRole === null）；支持点击锁定或用 @ 临时指定
  const [lockedRole, setLockedRole] = useState<ExpertRole | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingRole, setStreamingRole] = useState<ExpertRole>("firmware");
  const [streamingRouteSource, setStreamingRouteSource] = useState<"auto" | "mention" | "locked">("auto");
  const [streamingProviderName, setStreamingProviderName] = useState("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages.length, streamingContent]);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const hasConfiguredModel = providers.some((p) => p.hasKey);

  // 实时预览当前输入将被路由到哪个专家及哪个有效供应商
  const previewRoute = useMemo(() => {
    if (!input.trim()) {
      return lockedRole
        ? { role: lockedRole, source: "locked" as const, reason: "已手动锁定该专家视角" }
        : null;
    }
    return resolveExpertForPrompt(input, {
      lockedRole,
      projectType: activeProject?.projectType,
    });
  }, [input, lockedRole, activeProject?.projectType]);

  const headerRole: ExpertRole = previewRoute?.role ?? lockedRole ?? "firmware";
  const headerResolved = useMemo(
    () => resolveEffectiveProvider(providers, expertModelOverrides, headerRole),
    [providers, expertModelOverrides, headerRole]
  );

  if (!hasConfiguredModel) {
    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-4">
          <h1 className="page-title m-0">专家对话</h1>
        </div>
        <section className="blueprint-card flex flex-col items-start gap-4 p-8">
          <KeyRound className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">尚未配置大模型供应商</h2>
          <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
            配置你的模型 API Key（或添加带 Key 的自定义供应商，或启用本机 Ollama）后，即可开启单对话框自动路由四专家实时诊断。
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              onClick={() => {
                setSettingsTab("providers");
                setActivePage("settings");
              }}
              className="btn-primary"
            >
              <span>前往配置模型供应商</span>
            </button>
            <button onClick={enableLocalOllama} className="btn-secondary">
              <span>启用本机 Ollama</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  const handleSend = async (customPrompt?: string) => {
    const rawPrompt = (customPrompt ?? input).trim();
    if (!rawPrompt || sending) return;

    const routed = resolveExpertForPrompt(rawPrompt, {
      lockedRole,
      projectType: activeProject?.projectType,
    });
    const resolvedProv = resolveEffectiveProvider(
      providers,
      expertModelOverrides,
      routed.role
    );
    const effectiveProvider = resolvedProv.provider ?? providers[0];

    addChatMessage({
      role: "user",
      expertRole: routed.role,
      content: rawPrompt,
      routeSource: routed.source,
      routeReason: routed.reason,
    });
    if (!customPrompt) setInput("");
    setSending(true);
    setStreamingContent("");
    setStreamingRole(routed.role);
    setStreamingRouteSource(routed.source);
    setStreamingProviderName(
      `${effectiveProvider.name} (${effectiveProvider.model})`
    );

    try {
      const weakNodes = [...knowledgeNodes]
        .sort((a, b) => a.masteryScore - b.masteryScore)
        .slice(0, 4);

      const res = await askExpertAgent({
        expertRole: routed.role,
        userPrompt: routed.cleanPrompt,
        provider: effectiveProvider,
        context: {
          project: activeProject,
          activeFileName: activeEditorFile,
          activeFileSnippet: activeEditorSnippet,
          recentBuildOutput,
          devices,
          recentBugs: bugs,
          weakNodes,
          knowledgeDocs,
        },
        onDelta: (delta) => {
          setStreamingContent((prev) => prev + delta);
        },
      });

      if (res.tokensUsed > 0) {
        recordTokenUsage(effectiveProvider.id, effectiveProvider.model, res.tokensUsed);
      }

      // 对标 DeepTutor：故障类问答自动沉淀结构化记录进错题图谱（仅在模型成功回答时沉淀）
      const isFaultQuestion =
        !res.remoteError &&
        /fault|hardfault|crash|error|busy|timeout|报错|死锁|崩溃|丢帧|复位|溢出/i.test(
          routed.cleanPrompt
        );
      let autoSaved = false;
      if (isFaultQuestion && activeProject) {
        addBug({
          projectId: activeProject.id,
          title: `专家诊断：${routed.cleanPrompt.slice(0, 28)}`,
          symptom: routed.cleanPrompt,
          logEvidence: activeEditorFile ? `关联文件：${activeEditorFile}` : "专家对话自动沉淀",
          rootCause: res.understandingPoint,
          solution: res.citations[0]
            ? `参照 ${res.citations[0].docTitle} (${res.citations[0].chapter}) 修改并实测验证`
            : "核对原厂手册并实测寄存器/波形验证",
          status: "open",
          recurrenceCount: 1,
          knowledgeNodeIds: [],
          manualRef: res.citations[0]?.chapter,
        });
        autoSaved = true;
      }

      addChatMessage({
        role: "assistant",
        expertRole: routed.role,
        content: res.content,
        citations: res.citations,
        understandingPoint: res.understandingPoint,
        confirmedUnderstanding: false,
        savedToGraph: autoSaved,
        tokensUsed: res.tokensUsed,
        routeSource: routed.source,
        routeReason: routed.reason,
        providerName: `${effectiveProvider.name} · ${effectiveProvider.model}`,
      });
    } catch (err) {
      addChatMessage({
        role: "assistant",
        expertRole: routed.role,
        content: `**专家对话执行异常**：${err instanceof Error ? err.message : String(err)}\n\n请检查模型配置后重试。`,
        tokensUsed: 0,
        routeSource: routed.source,
        routeReason: routed.reason,
        providerName: `${effectiveProvider.name} · ${effectiveProvider.model}`,
      });
    } finally {
      setStreamingContent("");
      setSending(false);
    }
  };

  const insertMention = (mention: string) => {
    setInput((prev) => {
      const stripped = prev.replace(
        /^@(?:硬件专家|硬件|hw|固件专家|固件|mcu|fw|linux-ros专家|linux-ros|linux专家|ros专家|ros2|ros|linux|上位机|测试验证专家|测试专家|测试|验证|qa)\b[\s:：,，]*/i,
        ""
      );
      return `${mention} ${stripped}`;
    });
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-140px)] max-w-[1040px] flex-col gap-5">
      {/* 标题与单对话框自动路由 / 手动锁定栏 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">专家对话</h1>
          <p className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
            已注入上下文：
            {activeProject
              ? `${activeProject.profile.chip.split(" ")[0]} · ${activeProject.profile.serialPort || "未指定串口"}`
              : "未选工程"}
            {activeEditorFile ? ` · ${activeEditorFile}` : ""} ·{" "}
            {headerResolved.provider
              ? `${headerResolved.provider.name}（${headerResolved.provider.model}）${
                  headerResolved.isFallback ? " · 自动回退" : ""
                }`
              : "未配置模型"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setLockedRole(null)}
            className={
              lockedRole === null
                ? "btn-secondary !border-[var(--accent)] !bg-[var(--accent-soft)] !text-[var(--accent)]"
                : "btn-ghost"
            }
            title="根据问题内容自动切换硬件/固件/Linux-ROS/测试专家"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>自动路由</span>
          </button>

          {EXPERT_ROLES.map((role) => {
            const meta = EXPERT_META[role];
            const isLocked = lockedRole === role;
            return (
              <button
                key={role}
                onClick={() => setLockedRole(isLocked ? null : role)}
                title={isLocked ? "点击解锁恢复自动路由" : `锁定使用「${meta.name}」`}
                className={
                  isLocked
                    ? "btn-secondary !border-[var(--accent)] !bg-[var(--accent-soft)] !text-[var(--accent)]"
                    : "btn-ghost"
                }
              >
                {isLocked ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3 w-3 opacity-60" />
                )}
                <span>{meta.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 对话主区：单对话流，按消息标注真实专家徽标 */}
      <section className="blueprint-card flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto px-6">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-start justify-center gap-2 py-10 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
            <div className="sub-title">
              {lockedRole
                ? `已锁定「${EXPERT_META[lockedRole].name}」视角`
                : "单对话框智能路由已就绪"}
            </div>
            <p className="max-w-[66ch]">
              直接描述问题或粘贴日志，系统会自动匹配最合适的专家（硬件 / 固件 / Linux-ROS / 测试验证）并在每条回复标注专家徽标；也可以输入{" "}
              <span className="font-mono-data text-[var(--accent)]">@硬件 @固件 @Linux @测试</span>{" "}
              临时指定，或点击右上角锁定某位专家。
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const meta = EXPERT_META[msg.expertRole];
            const badge = EXPERT_BADGE_STYLE[msg.expertRole];
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`py-6 ${isUser ? "bg-[var(--bg-canvas)]/55 -mx-6 px-6" : ""}`}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-muted)]">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: isUser ? "var(--text-muted)" : badge.colorVar,
                      }}
                    />
                    {isUser ? (
                      <span>我的提问</span>
                    ) : (
                      <>
                        <span
                          className="rounded-[var(--radius-xs)] px-2 py-0.5 text-[12px] font-semibold"
                          style={{
                            color: badge.colorVar,
                            backgroundColor: badge.softVar,
                          }}
                        >
                          {meta.name}
                        </span>
                        <span className="font-mono-data text-[11.5px] font-normal text-[var(--text-muted)]">
                          {routeSourceLabel(msg.routeSource)}
                        </span>
                        {msg.providerName && (
                          <span className="font-mono-data text-[11.5px] font-normal text-[var(--text-muted)]">
                            · {msg.providerName}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className="font-mono-data text-[12px]">
                    {msg.tokensUsed ? `${msg.tokensUsed} tok` : isUser ? "" : "离线知识库"}
                  </span>
                </div>

                <MarkdownRenderer content={msg.content} />

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-4 border-l-2 border-[var(--border-default)] pl-4 text-[13px]">
                    <div className="font-medium text-[var(--text-secondary)]">引用出处</div>
                    <ul className="mt-1.5 space-y-1 text-[var(--text-secondary)]">
                      {msg.citations.map((c, idx) => (
                        <li key={idx}>
                          <span className="text-[var(--text-primary)]">{c.docTitle}</span>
                          <span className="font-mono-data ml-2 text-[var(--accent)]">
                            {c.chapter}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!isUser && msg.understandingPoint && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-[13px]">
                    <span className="flex-1 text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">理解确认：</strong>
                      {msg.understandingPoint}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => confirmMessageUnderstanding(msg.id)}
                        disabled={msg.confirmedUnderstanding}
                        className="btn-secondary"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-pass)]" />
                        <span>{msg.confirmedUnderstanding ? "已确认" : "确认理解"}</span>
                      </button>
                      <button
                        disabled={msg.savedToGraph}
                        onClick={() => {
                          if (!activeProject) return;
                          addBug({
                            projectId: activeProject.id,
                            title: `专家诊断沉淀 · ${meta.name}`,
                            symptom: msg.content.slice(0, 110),
                            logEvidence: "来自专家对话复盘",
                            rootCause: msg.understandingPoint || "待进一步实测验证",
                            solution: "按专家建议完成验证并回归",
                            status: "open",
                            recurrenceCount: 1,
                            knowledgeNodeIds: ["kn-dma"],
                          });
                          markMessageSavedToGraph(msg.id);
                        }}
                        className="btn-ghost"
                      >
                        <GitFork className="h-3.5 w-3.5" />
                        <span>{msg.savedToGraph ? "已入图谱" : "沉淀入图谱"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* 实时 SSE 流式输出占位区 */}
        {sending && (
          <div className="py-6">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-muted)]">
              <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
                <span
                  className="rounded-[var(--radius-xs)] px-2 py-0.5 text-[12px] font-semibold"
                  style={{
                    color: EXPERT_BADGE_STYLE[streamingRole].colorVar,
                    backgroundColor: EXPERT_BADGE_STYLE[streamingRole].softVar,
                  }}
                >
                  {EXPERT_META[streamingRole].name}
                </span>
                <span className="font-mono-data text-[11.5px] font-normal text-[var(--text-muted)]">
                  {routeSourceLabel(streamingRouteSource)}
                </span>
              </span>
              <span className="font-mono-data text-[12px] text-[var(--accent)]">
                后端流式接收中 · {streamingProviderName}
              </span>
            </div>
            {streamingContent ? (
              <MarkdownRenderer content={streamingContent} />
            ) : (
              <p className="text-[14px] text-[var(--text-muted)]">
                正在通过 Rust 后端连接「{streamingProviderName}」并生成回答...
              </p>
            )}
          </div>
        )}
        <div ref={chatEndRef} />
      </section>

      {/* 输入栏：支持快捷 @ 指定、路由实时预览与示例提问 */}
      <section className="blueprint-card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--text-muted)]">快捷指定：</span>
            {EXPERT_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => insertMention(EXPERT_BADGE_STYLE[role].mention)}
                className="btn-ghost !px-2 !py-0.5 font-mono-data text-[12px]"
              >
                {EXPERT_BADGE_STYLE[role].mention}
              </button>
            ))}
          </div>
          {previewRoute && (
            <span className="font-mono-data text-[12px] text-[var(--accent)]">
              将路由至：{EXPERT_META[previewRoute.role].name}（
              {routeSourceLabel(previewRoute.source)}）
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            "I2C 上拉电阻怎么选？3.3V 和 5V 电平转换要注意什么？",
            "STM32 串口 DMA 循环接收配合 IDLE 中断如何防丢帧？",
            "如何给串口协议设计边界测试用例和机器判卷验收方案？",
          ].map((q) => (
            <button key={q} onClick={() => void handleSend(q)} className="btn-ghost !px-2 !py-1 text-[12.5px]">
              {q}
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              lockedRole
                ? `已锁定「${EXPERT_META[lockedRole].name}」· 输入问题或用 @硬件/@固件/@Linux/@测试 临时切换...`
                : "直接提问（自动匹配最合适专家），或输入 @硬件 / @固件 / @Linux / @测试 临时指定..."
            }
            className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px]"
          />
          <button
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            className="btn-primary px-5"
          >
            <Send className="h-4 w-4" />
            <span>{sending ? "诊断中..." : "发送"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
