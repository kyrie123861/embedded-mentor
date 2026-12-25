import { useState } from "react";
import { CheckCircle2, GitFork, KeyRound, Send } from "lucide-react";
import { askExpertAgent, EXPERT_META } from "@/lib/llm";
import { useAppStore } from "@/store/useAppStore";
import type { ExpertRole } from "@/types/models";

const EXPERT_ROLES: ExpertRole[] = ["hardware", "firmware", "linux-ros", "testing"];

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="font-mono-data rounded-[2px] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[13px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function ExpertsPage() {
  const activeExpert = useAppStore((s) => s.activeExpert);
  const setActiveExpert = useAppStore((s) => s.setActiveExpert);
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

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const hasConfiguredModel = providers.some((p) => p.hasKey);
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
            配置你的模型 API Key（如 DeepSeek、通义千问、智谱、OpenAI、Claude），或启用本机 Ollama 后，即可开启带板卡上下文与知识库溯源的四专家实时诊断。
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

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const overrideProviderId = expertModelOverrides[activeExpert];
  const effectiveProvider =
    providers.find((p) => p.id === overrideProviderId) ??
    providers.find((p) => p.isPrimary) ??
    providers[0];

  const handleSend = async (customPrompt?: string) => {
    const prompt = (customPrompt ?? input).trim();
    if (!prompt || sending) return;

    addChatMessage({
      role: "user",
      expertRole: activeExpert,
      content: prompt,
    });
    if (!customPrompt) setInput("");
    setSending(true);

    const weakNodes = [...knowledgeNodes]
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .slice(0, 4);

    const res = await askExpertAgent({
      expertRole: activeExpert,
      userPrompt: prompt,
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
    });

    if (res.tokensUsed > 0) {
      recordTokenUsage(effectiveProvider.id, effectiveProvider.model, res.tokensUsed);
    }

    // 对标 DeepTutor：故障类问答自动沉淀结构化记录进 Bug 图谱
    const isFaultQuestion =
      /fault|hardfault|crash|error|busy|timeout|报错|死锁|崩溃|丢帧|复位|溢出/i.test(prompt);
    let autoSaved = false;
    if (isFaultQuestion && activeProject) {
      addBug({
        projectId: activeProject.id,
        title: `专家诊断：${prompt.slice(0, 28)}`,
        symptom: prompt,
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
      expertRole: activeExpert,
      content: res.content,
      citations: res.citations,
      understandingPoint: res.understandingPoint,
      confirmedUnderstanding: false,
      savedToGraph: autoSaved,
      tokensUsed: res.tokensUsed,
    });
    setSending(false);
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-140px)] max-w-[1040px] flex-col gap-6">
      {/* 标题与四专家切换 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">专家对话</h1>
          <p className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
            已注入板卡上下文：{activeProject ? `${activeProject.profile.chip.split(" ")[0]} · ${activeProject.profile.serialPort}` : "未选工程"}
            {activeEditorFile ? ` · ${activeEditorFile}` : ""} · {effectiveProvider.name}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {EXPERT_ROLES.map((role) => {
            const meta = EXPERT_META[role];
            const active = activeExpert === role;
            return (
              <button
                key={role}
                onClick={() => setActiveExpert(role)}
                className={
                  active
                    ? "btn-secondary !border-[var(--accent)] !bg-[var(--accent-soft)] !text-[var(--accent)]"
                    : "btn-secondary"
                }
              >
                {meta.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 对话主区：单卡片，内部用分隔线区分每条消息，支持空状态 */}
      <section className="blueprint-card flex-1 divide-y divide-[var(--border-default)] overflow-y-auto px-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-start justify-center gap-2 py-10 text-[14px] text-[var(--text-secondary)]">
            <div className="sub-title">开始与「{EXPERT_META[activeExpert].name}」对话</div>
            <p>
              当前上下文：{activeProject ? `${activeProject.name}（${activeProject.profile.chip}）` : "尚未创建项目"}。直接描述报错现象或粘贴串口日志，回答将自动引用本地知识库出处。
            </p>
          </div>
        ) : (
          messages.map((msg) => {
          const meta = EXPERT_META[msg.expertRole];
          const isUser = msg.role === "user";
          return (
            <div key={msg.id} className="py-5">
              <div className="mb-2 flex items-center justify-between text-[13px] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  {isUser ? "我的提问" : meta.name}
                </span>
                <span className="font-mono-data">
                  {msg.tokensUsed ? `${msg.tokensUsed} tok` : "离线知识库"}
                </span>
              </div>

              <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                {renderInlineMarkdown(msg.content)}
              </div>

              {/* 出处（无嵌套框，纯缩进列表） */}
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

              {/* 理解确认与沉淀（降级为描边/文字按钮） */}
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
      </section>

      {/* 输入栏：全页唯一橙色主按钮「发送」 */}
      <section className="blueprint-card space-y-3 p-5">
        <div className="flex flex-wrap gap-2">
          {(activeProject?.profile.chip.toLowerCase().includes("esp32")
            ? [
                "ESP32 Guru Meditation LoadProhibited 如何定位源码行？",
                "ESP32-S3 UART / I2C 引脚配置与上拉有哪些坑？",
                "如何给我的 ESP32 项目设计 60 秒串口自检用例？",
              ]
            : [
                "如何根据串口崩溃日志快速定位源码行与根因？",
                "I2C 设备复位后总线卡死如何做 Bus Clear 恢复？",
                "如何设计可机器判卷的串口验收日志标志？",
              ]
          ).map((q) => (
            <button key={q} onClick={() => handleSend(q)} className="btn-ghost !px-2 !py-1">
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
            placeholder={`向「${EXPERT_META[activeExpert].name}」提问或粘贴串口日志...`}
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
