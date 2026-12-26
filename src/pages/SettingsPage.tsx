import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { ENGINEERING_QUOTES } from "@/data/seedData";
import { EXPERT_META, testProviderConnection } from "@/lib/llm";
import {
  isTauriRuntime,
  nativeExportTextFile,
  nativeListSerialPorts,
  type SerialPortInfo,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type { ExpertRole, SettingsTabId, ThemeMode } from "@/types/models";

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "providers", label: "模型供应商" },
  { id: "hardware", label: "硬件配置" },
  { id: "knowledge-sync", label: "本地索引状态" },
  { id: "appearance", label: "主题与开场" },
  { id: "export", label: "数据导出" },
];

export function SettingsPage() {
  const settingsTab = useAppStore((s) => s.settingsTab);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const providers = useAppStore((s) => s.providers);
  const setPrimaryProvider = useAppStore((s) => s.setPrimaryProvider);
  const enableLocalOllama = useAppStore((s) => s.enableLocalOllama);
  const updateProviderConfig = useAppStore((s) => s.updateProviderConfig);
  const saveProviderSecret = useAppStore((s) => s.saveProviderSecret);
  const clearProviderSecret = useAppStore((s) => s.clearProviderSecret);
  const addCustomProvider = useAppStore((s) => s.addCustomProvider);
  const removeCustomProvider = useAppStore((s) => s.removeCustomProvider);
  const expertModelOverrides = useAppStore((s) => s.expertModelOverrides);
  const setExpertModelOverride = useAppStore((s) => s.setExpertModelOverride);

  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const updateHardwareStatus = useAppStore((s) => s.updateHardwareStatus);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const splashEnabled = useAppStore((s) => s.splashEnabled);
  const setSplashEnabled = useAppStore((s) => s.setSplashEnabled);
  const kbVersion = useAppStore((s) => s.kbVersion);
  const knowledgeDocs = useAppStore((s) => s.knowledgeDocs);
  const refreshLocalKnowledgeIndex = useAppStore((s) => s.refreshLocalKnowledgeIndex);

  const projects = useAppStore((s) => s.projects);
  const bugs = useAppStore((s) => s.bugs);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const capabilitySnapshots = useAppStore((s) => s.capabilitySnapshots);
  const devices = useAppStore((s) => s.devices);
  const clearAllUserData = useAppStore((s) => s.clearAllUserData);

  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [savingKeyId, setSavingKeyId] = useState<string | null>(null);
  const [providerActionError, setProviderActionError] = useState<string>("");
  const [customName, setCustomName] = useState("");
  const [customFormat, setCustomFormat] = useState<"openai" | "anthropic">("openai");
  const [customUrl, setCustomUrl] = useState("");
  const [customModel, setCustomModel] = useState("");
  const [customKey, setCustomKey] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customFeedback, setCustomFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [scannedPorts, setScannedPorts] = useState<SerialPortInfo[]>([]);
  const [scanningPorts, setScanningPorts] = useState(false);
  const [scanDone, setScanDone] = useState(false);
  const [scanError, setScanError] = useState("");
  const [kbRefreshNotice, setKbRefreshNotice] = useState("");
  const [exportNotice, setExportNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleTest = async (providerId: string) => {
    const prov = providers.find((p) => p.id === providerId);
    if (!prov) return;
    setProviderActionError("");
    setTestingId(providerId);
    try {
      const res = await testProviderConnection(prov, keyDrafts[providerId]?.trim() || undefined);
      updateProviderConfig(providerId, {
        lastTestStatus: res.ok ? "ok" : "error",
        lastTestLatencyMs: res.latencyMs,
        lastTestMessage: res.message,
      });
    } catch (err) {
      updateProviderConfig(providerId, {
        lastTestStatus: "error",
        lastTestMessage: `测试连接异常：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleAddCustom = async () => {
    setCustomFeedback(null);
    setAddingCustom(true);
    try {
      const res = await addCustomProvider({
        name: customName,
        baseUrl: customUrl,
        model: customModel,
        apiFormat: customFormat,
        apiKey: customKey,
      });
      if (!res.ok) {
        setCustomFeedback({ kind: "error", text: res.error || "添加失败" });
        return;
      }
      setCustomName("");
      setCustomUrl("");
      setCustomModel("");
      setCustomKey("");
      setCustomFeedback({
        kind: "ok",
        text: res.promotedToPrimary
          ? "自定义供应商已添加并自动设为主供应商（API Key 已加密存储），可直接前往「专家对话」使用。"
          : "自定义供应商已添加（API Key 仅加密写入系统凭据管理器，永不明文展示或回传前端）。",
      });
    } catch (err) {
      setCustomFeedback({
        kind: "error",
        text: `添加失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setAddingCustom(false);
    }
  };

  const handleExportReport = async () => {
    setExportNotice(null);
    const latest = capabilitySnapshots[capabilitySnapshots.length - 1];
    const md = [
      `# 嵌入式项目陪跑导师 · 个人成长报告`,
      ``,
      `生成时间：${new Date().toLocaleString()}`,
      `累计工程数：${projects.length} ｜ 累计沉淀 Bug：${bugs.length} ｜ 器件库存：${devices.length}`,
      ``,
      `## 一、六维能力画像`,
      ...(latest?.dimensions.map(
        (d) =>
          `- **${d.dimension}**：${
            d.score === null ? "未测评" : `${d.score}%（变化 ${d.delta >= 0 ? "+" : ""}${d.delta}）`
          }`
      ) ?? []),
      ``,
      `## 二、已沉淀错题图谱记录`,
      ...bugs.map(
        (b) =>
          `### [${b.status.toUpperCase()}] ${b.title}（复现 ×${b.recurrenceCount}）\n- 现象：${b.symptom}\n- 根因：${b.rootCause}\n- 解法：${b.solution}`
      ),
    ].join("\n");
    try {
      const res = await nativeExportTextFile(
        "embedded-mentor-growth-report.md",
        md,
        "Markdown 文档 (*.md)|*.md|所有文件 (*.*)|*.*",
        "text/markdown;charset=utf-8"
      );
      if (res.saved) {
        setExportNotice({ kind: "ok", text: `成长报告已导出至：${res.path}` });
      }
    } catch (err) {
      setExportNotice({
        kind: "error",
        text: `导出失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleExportGraphJson = async () => {
    setExportNotice(null);
    try {
      const res = await nativeExportTextFile(
        "embedded-mentor-bug-graph.json",
        JSON.stringify({ bugs, knowledgeNodes }, null, 2),
        "JSON 文件 (*.json)|*.json|所有文件 (*.*)|*.*",
        "application/json"
      );
      if (res.saved) {
        setExportNotice({ kind: "ok", text: `错题图谱已导出至：${res.path}` });
      }
    } catch (err) {
      setExportNotice({
        kind: "error",
        text: `导出失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleExportDevicesCsv = async () => {
    setExportNotice(null);
    const header = "型号,类别,数量,接口,电平,驱动状态,备注";
    const rows = devices.map(
      (d) =>
        `"${d.model}","${d.category}",${d.quantity},"${d.interfaceType}","${d.voltageLevel}","${d.driverStatus}","${d.notes}"`
    );
    try {
      const res = await nativeExportTextFile(
        "embedded-mentor-devices.csv",
        [header, ...rows].join("\n"),
        "CSV 表格 (*.csv)|*.csv|所有文件 (*.*)|*.*",
        "text/csv;charset=utf-8"
      );
      if (res.saved) {
        setExportNotice({ kind: "ok", text: `器件仓库已导出至：${res.path}` });
      }
    } catch (err) {
      setExportNotice({
        kind: "error",
        text: `导出失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <div className="border-b border-[var(--border-default)] pb-4">
        <h1 className="page-title m-0">系统设置</h1>
      </div>

      {/* 标签栏 */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setSettingsTab(t.id)}
            className={
              settingsTab === t.id
                ? "btn-secondary !border-[var(--accent)] !bg-[var(--accent-soft)] !text-[var(--accent)]"
                : "btn-ghost"
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. 模型供应商（CC Switch 形态） */}
      {settingsTab === "providers" && (
        <div className="space-y-6">
          <p className="text-[14px] text-[var(--text-secondary)]">
            {isTauriRuntime()
              ? "API Key 通过 Windows 系统凭据管理器加密存储（前端永不读取明文，仅显示「已保存」），全部测试连接与专家对话均由 Rust 后端直连。"
              : "当前为浏览器预览模式；真实模型连接测试与对话已统一收口到桌面端 Rust 后端代理。"}
          </p>

          {providerActionError && (
            <div className="rounded-[var(--radius-xs)] border border-[var(--status-fail)] bg-[var(--status-fail-soft)] px-3 py-2 text-[13px] text-[var(--status-fail)]">
              {providerActionError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {providers.map((prov) => (
              <section
                key={prov.id}
                className={`blueprint-card min-w-0 space-y-3.5 overflow-hidden p-5 ${
                  prov.isPrimary ? "border-[var(--accent)]" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <h2
                      className="sub-title m-0 min-w-0 truncate"
                      title={prov.name}
                    >
                      {prov.name}
                    </h2>
                    {prov.isPrimary && (
                      <span className="shrink-0 font-mono-data text-[12.5px] text-[var(--accent)]">
                        当前主用
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setPrimaryProvider(prov.id)}
                      disabled={prov.isPrimary}
                      className="btn-ghost"
                    >
                      {prov.isPrimary ? "已启用" : "设为主供应商"}
                    </button>
                    {prov.preset === "custom" && (
                      <button
                        onClick={async () => {
                          setProviderActionError("");
                          try {
                            await removeCustomProvider(prov.id);
                          } catch (err) {
                            setProviderActionError(
                              `删除供应商失败：${err instanceof Error ? err.message : String(err)}`
                            );
                          }
                        }}
                        title="删除自定义供应商并清理密钥"
                        className="btn-ghost !p-1.5 text-[var(--text-muted)] hover:text-[var(--status-fail)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {prov.preset === "ollama" ? (
                  <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
                    <span>{prov.hasKey ? "已启用本地 Ollama 服务" : "需本地先启动 Ollama 服务"}</span>
                    {!prov.hasKey && (
                      <button onClick={enableLocalOllama} className="btn-secondary">
                        启用 Ollama
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex min-w-0 gap-2">
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={keyDrafts[prov.id] ?? ""}
                      onChange={(e) =>
                        setKeyDrafts((s) => ({ ...s, [prov.id]: e.target.value }))
                      }
                      placeholder={
                        prov.hasKey ? "已保存（系统凭据管理器加密）" : "输入 API Key..."
                      }
                      className="font-mono-data min-w-0 flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                    />
                    <button
                      disabled={savingKeyId === prov.id}
                      onClick={async () => {
                        if (!keyDrafts[prov.id]?.trim()) return;
                        setProviderActionError("");
                        setSavingKeyId(prov.id);
                        try {
                          await saveProviderSecret(prov.id, keyDrafts[prov.id]);
                          setKeyDrafts((s) => ({ ...s, [prov.id]: "" }));
                        } catch (err) {
                          setProviderActionError(
                            `保存密钥失败：${err instanceof Error ? err.message : String(err)}`
                          );
                        } finally {
                          setSavingKeyId(null);
                        }
                      }}
                      className="btn-secondary shrink-0"
                    >
                      {savingKeyId === prov.id ? "保存中..." : "保存"}
                    </button>
                    {prov.hasKey && (
                      <button
                        disabled={savingKeyId === prov.id}
                        onClick={async () => {
                          setProviderActionError("");
                          setSavingKeyId(prov.id);
                          try {
                            await clearProviderSecret(prov.id);
                          } catch (err) {
                            setProviderActionError(
                              `清除密钥失败：${err instanceof Error ? err.message : String(err)}`
                            );
                          } finally {
                            setSavingKeyId(null);
                          }
                        }}
                        className="btn-ghost shrink-0"
                      >
                        清除
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    list={`models-${prov.id}`}
                    value={prov.model}
                    onChange={(e) => {
                      const res = updateProviderConfig(prov.id, { model: e.target.value });
                      if (!res.ok && res.error) setProviderActionError(res.error);
                      else setProviderActionError("");
                    }}
                    placeholder="模型名"
                    className="font-mono-data min-w-0 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
                  />
                  <datalist id={`models-${prov.id}`}>
                    {prov.availableModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <input
                    value={prov.baseUrl}
                    onChange={(e) => {
                      const res = updateProviderConfig(prov.id, { baseUrl: e.target.value });
                      if (!res.ok && res.error) setProviderActionError(res.error);
                      else setProviderActionError("");
                    }}
                    placeholder="接口地址"
                    className="font-mono-data min-w-0 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
                  />
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-[13px]">
                  <span className="truncate font-mono-data text-[var(--text-secondary)]">
                    {prov.monthlyTokens.toLocaleString()} tok · ¥{prov.estimatedCostCny.toFixed(2)}
                  </span>
                  <button
                    onClick={() => void handleTest(prov.id)}
                    disabled={testingId === prov.id}
                    className="btn-ghost shrink-0"
                  >
                    <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>{testingId === prov.id ? "测试中..." : "测试连接"}</span>
                  </button>
                </div>

                {prov.lastTestMessage && (
                  <div
                    className="flex items-start gap-2 text-[13px]"
                    style={{
                      color:
                        prov.lastTestStatus === "ok"
                          ? "var(--status-pass)"
                          : "var(--status-fail)",
                    }}
                  >
                    {prov.lastTestStatus === "ok" ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 break-words line-clamp-3">
                      {prov.lastTestMessage}
                    </span>
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* 自定义供应商：字段严格对应 + 名称防 Key 泄漏 + 密码框直存密钥 */}
          <section className="blueprint-card space-y-4 p-5">
            <div>
              <h2 className="section-title m-0">添加自定义供应商</h2>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                支持任意 OpenAI 兼容或 Anthropic 协议中转站/自建服务；名称留空自动按域名命名，API Key 严格走密码框并加密存盘。
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="text-[12.5px] text-[var(--text-secondary)]">
                  供应商名称（选填，留空自动命名）
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={40}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="例如：实验室网关 / 硅基流动"
                  className="mt-1 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                />
              </div>
              <div>
                <label className="text-[12.5px] text-[var(--text-secondary)]">
                  协议格式
                </label>
                <select
                  value={customFormat}
                  onChange={(e) =>
                    setCustomFormat(e.target.value as "openai" | "anthropic")
                  }
                  className="mt-1 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                >
                  <option value="openai">OpenAI 兼容 (/chat/completions)</option>
                  <option value="anthropic">Anthropic 协议 (/messages)</option>
                </select>
              </div>
              <div>
                <label className="text-[12.5px] text-[var(--text-secondary)]">
                  接口地址 Base URL *
                </label>
                <input
                  type="url"
                  autoComplete="off"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://api.example.com/v1"
                  className="font-mono-data mt-1 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>
              <div>
                <label className="text-[12.5px] text-[var(--text-secondary)]">
                  默认模型名 *
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="例如：deepseek-chat / qwen-plus / gpt-4o-mini"
                  className="font-mono-data mt-1 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[12.5px] text-[var(--text-secondary)]">
                  API Key（选填，将直接加密写入系统凭据管理器）
                </label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                    placeholder="sk-...（可留空，添加后再于卡片中填写）"
                    className="font-mono-data min-w-[220px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                  />
                  <button
                    disabled={addingCustom}
                    onClick={() => void handleAddCustom()}
                    className="btn-primary shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{addingCustom ? "添加中..." : "添加供应商"}</span>
                  </button>
                </div>
              </div>
            </div>

            {customFeedback && (
              <div
                className="rounded-[var(--radius-xs)] border px-3 py-2 text-[13px]"
                style={{
                  borderColor:
                    customFeedback.kind === "ok"
                      ? "var(--status-pass)"
                      : "var(--status-fail)",
                  backgroundColor:
                    customFeedback.kind === "ok"
                      ? "var(--status-pass-soft)"
                      : "var(--status-fail-soft)",
                  color:
                    customFeedback.kind === "ok"
                      ? "var(--status-pass)"
                      : "var(--status-fail)",
                }}
              >
                {customFeedback.text}
              </div>
            )}
          </section>

          {/* 专家独立模型覆盖 */}
          <section className="blueprint-card space-y-4 p-5">
            <h2 className="section-title m-0">专家级模型覆盖（未指定则跟随主供应商）</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {(Object.keys(EXPERT_META) as ExpertRole[]).map((role) => (
                <div key={role} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-[14px] font-medium">{EXPERT_META[role].name}</span>
                  <select
                    value={expertModelOverrides[role] ?? ""}
                    onChange={(e) =>
                      setExpertModelOverride(role, e.target.value || undefined)
                    }
                    className="w-64 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
                  >
                    <option value="">跟随主供应商</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.model})
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 2. 硬件配置 */}
      {settingsTab === "hardware" && (
        <section className="blueprint-card max-w-2xl space-y-5 p-5">
          <h2 className="section-title m-0">串口与上位机连接</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[13px] text-[var(--text-secondary)]">串口号</label>
              <input
                value={hardwareStatus.serialPort}
                onChange={(e) => updateHardwareStatus({ serialPort: e.target.value })}
                placeholder="留空自动检测（点击下方扫描本机串口）"
                className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
            </div>
            <div>
              <label className="text-[13px] text-[var(--text-secondary)]">波特率</label>
              <select
                value={hardwareStatus.baudRate}
                onChange={(e) => updateHardwareStatus({ baudRate: Number(e.target.value) })}
                className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              >
                {[9600, 57600, 115200, 230400, 460800, 921600].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="text-[13px] text-[var(--text-secondary)]">上位机 SSH 地址</label>
              <input
                value={hardwareStatus.sshHost}
                onChange={(e) => updateHardwareStatus({ sshHost: e.target.value })}
                placeholder="例如：ubuntu@192.168.1.100"
                className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={scanningPorts}
              onClick={async () => {
                setScanError("");
                setScanningPorts(true);
                try {
                  const list = await nativeListSerialPorts();
                  setScannedPorts(list);
                  setScanDone(true);
                  if (list.length > 0 && !hardwareStatus.serialPort) {
                    updateHardwareStatus({ serialPort: list[0].name });
                  }
                } catch (err) {
                  setScanError(err instanceof Error ? err.message : String(err));
                } finally {
                  setScanningPorts(false);
                }
              }}
              className="btn-primary"
            >
              <Terminal className="h-4 w-4" />
              <span>{scanningPorts ? "扫描中..." : "扫描本机串口"}</span>
            </button>
            <button
              onClick={() =>
                updateHardwareStatus({
                  mode: hardwareStatus.mode === "live" ? "replay" : "live",
                })
              }
              className="btn-secondary"
            >
              当前模式：{hardwareStatus.mode === "live" ? "真机直连" : "日志回放"}
            </button>
          </div>
          {scanError && (
            <div className="text-[13px] text-[var(--status-fail)]">{scanError}</div>
          )}
          {scanDone && scannedPorts.length === 0 && !scanError && (
            <div className="text-[13px] text-[var(--text-secondary)]">
              未检测到可用物理串口（请检查 USB-TTL / 开发板连接与驱动后重新扫描）。
            </div>
          )}
          {scannedPorts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-[var(--text-secondary)]">检测到端口（点击选用）：</span>
              {scannedPorts.map((p) => (
                <button
                  key={p.name}
                  onClick={() => updateHardwareStatus({ serialPort: p.name })}
                  className="btn-secondary !py-1 font-mono-data text-[12.5px]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. 本地索引状态 */}
      {settingsTab === "knowledge-sync" && (
        <section className="blueprint-card max-w-2xl space-y-5 p-5">
          <div>
            <h2 className="section-title m-0">本地知识索引状态</h2>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              当前知识文库为完全离线本地索引（内置开源文档快照 + 常见芯片手册示例索引 + 个人笔记与 PDF 切分），不依赖远程云端同步服务。
            </p>
          </div>
          <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">应用与索引版本</span>
              <span className="font-mono-data">v{kbVersion}</span>
            </div>
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">总索引条目</span>
              <span className="font-mono-data">{knowledgeDocs.length} 篇</span>
            </div>
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">开源文档 / 手册示例 / 个人笔记与 PDF</span>
              <span className="font-mono-data">
                {knowledgeDocs.filter((d) => d.layer === "public").length} /{" "}
                {knowledgeDocs.filter((d) => d.layer === "manual-index").length} /{" "}
                {knowledgeDocs.filter((d) => d.layer === "personal").length}
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              const info = refreshLocalKnowledgeIndex();
              setKbRefreshNotice(
                `本地索引状态已刷新（v${info.version}）：共 ${info.total} 篇，新增内置条目 ${info.addedBuiltin} 篇，个人资料 ${info.personalCount} 篇完整保留。`
              );
            }}
            className="btn-primary"
          >
            <RefreshCw className="h-4 w-4" />
            <span>刷新本地索引状态</span>
          </button>
          {kbRefreshNotice && (
            <div className="rounded-[var(--radius-xs)] border border-[var(--status-pass)] bg-[var(--status-pass-soft)] px-3 py-2 text-[13px] text-[var(--status-pass)]">
              {kbRefreshNotice}
            </div>
          )}
        </section>
      )}

      {/* 4. 主题与开场 */}
      {settingsTab === "appearance" && (
        <section className="blueprint-card max-w-2xl space-y-5 p-5">
          <h2 className="section-title m-0">主题与开场仪式</h2>
          <div className="flex flex-wrap gap-3">
            {(
              [
                ["light", "浅色纸面"],
                ["dark", "深色石墨"],
                ["system", "跟随系统"],
              ] as Array<[ThemeMode, string]>
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => setTheme(m)}
                className={theme === m ? "btn-primary" : "btn-secondary"}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center justify-between border-t border-[var(--border-default)] pt-4 text-[14px]">
            <div>
              <div className="font-medium">启用开场仪式（3 秒工程名言）</div>
              <div className="text-[13px] text-[var(--text-secondary)]">
                任意点击或按键可跳过
              </div>
            </div>
            <input
              type="checkbox"
              checked={splashEnabled}
              onChange={(e) => setSplashEnabled(e.target.checked)}
            />
          </label>

          <div className="border-t border-[var(--border-default)] pt-4">
            <div className="mb-2 text-[13px] text-[var(--text-muted)]">
              内置工程名言库（{ENGINEERING_QUOTES.length} 条）
            </div>
            <div className="divide-y divide-[var(--border-subtle)] text-[13px]">
              {ENGINEERING_QUOTES.map((q, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
                  <span>“{q.text}”</span>
                  <span className="shrink-0 text-[var(--text-muted)]">{q.tag}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. 数据导出与重置 */}
      {settingsTab === "export" && (
        <section className="blueprint-card max-w-2xl space-y-5 p-5">
          <h2 className="section-title m-0">数据导出与本地重置</h2>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => void handleExportReport()} className="btn-primary">
              <Download className="h-4 w-4" />
              <span>导出成长报告 (.md)</span>
            </button>
            <button onClick={() => void handleExportGraphJson()} className="btn-secondary">
              <Download className="h-4 w-4" />
              <span>导出错题图谱 (.json)</span>
            </button>
            <button onClick={() => void handleExportDevicesCsv()} className="btn-secondary">
              <Download className="h-4 w-4" />
              <span>导出器件仓库 (.csv)</span>
            </button>
          </div>
          {exportNotice && (
            <div
              className="rounded-[var(--radius-xs)] border px-3 py-2 text-[13px] break-all"
              style={{
                borderColor:
                  exportNotice.kind === "ok"
                    ? "var(--status-pass)"
                    : "var(--status-fail)",
                backgroundColor:
                  exportNotice.kind === "ok"
                    ? "var(--status-pass-soft)"
                    : "var(--status-fail-soft)",
                color:
                  exportNotice.kind === "ok"
                    ? "var(--status-pass)"
                    : "var(--status-fail)",
              }}
            >
              {exportNotice.text}
            </div>
          )}
          <div className="border-t border-[var(--border-default)] pt-4">
            <button
              onClick={() => setConfirmClearOpen(true)}
              className="btn-secondary text-[var(--status-fail)]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>清空全部本地数据</span>
            </button>
          </div>

          {confirmClearOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-[var(--radius-sm)] border border-[var(--status-fail)] bg-[var(--bg-surface)] p-6">
                <h3 className="section-title m-0 text-[var(--status-fail)]">
                  确认清空全部本地数据？
                </h3>
                <p className="mt-3 text-[14px] text-[var(--text-secondary)]">
                  此操作将删除本机所有项目、任务、错题图谱、能力快照、器件仓库与对话记录，恢复到全新出厂空状态（公共知识文库与模型供应商预设保留）。
                </p>
                <div className="mt-5 flex justify-end gap-3">
                  <button
                    onClick={() => setConfirmClearOpen(false)}
                    className="btn-secondary"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => {
                      clearAllUserData();
                      setConfirmClearOpen(false);
                    }}
                    className="btn-primary !border-[var(--status-fail)] !bg-[var(--status-fail)]"
                  >
                    确认清空并重置
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
