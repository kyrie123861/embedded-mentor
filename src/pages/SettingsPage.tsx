import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
  Terminal,
  XCircle,
  Zap,
} from "lucide-react";
import { ENGINEERING_QUOTES } from "@/data/seedData";
import { EXPERT_META, testProviderConnection } from "@/lib/llm";
import { isTauriRuntime, nativeListSerialPorts } from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type { ExpertRole, SettingsTabId, ThemeMode } from "@/types/models";

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "providers", label: "模型供应商" },
  { id: "hardware", label: "硬件配置" },
  { id: "knowledge-sync", label: "知识库同步" },
  { id: "appearance", label: "主题与开场" },
  { id: "export", label: "数据导出" },
];

function triggerDownload(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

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
  const expertModelOverrides = useAppStore((s) => s.expertModelOverrides);
  const setExpertModelOverride = useAppStore((s) => s.setExpertModelOverride);

  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const updateHardwareStatus = useAppStore((s) => s.updateHardwareStatus);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const splashEnabled = useAppStore((s) => s.splashEnabled);
  const setSplashEnabled = useAppStore((s) => s.setSplashEnabled);
  const kbVersion = useAppStore((s) => s.kbVersion);
  const kbLastSyncAt = useAppStore((s) => s.kbLastSyncAt);
  const knowledgeDocs = useAppStore((s) => s.knowledgeDocs);
  const syncPublicKnowledge = useAppStore((s) => s.syncPublicKnowledge);

  const projects = useAppStore((s) => s.projects);
  const bugs = useAppStore((s) => s.bugs);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const capabilitySnapshots = useAppStore((s) => s.capabilitySnapshots);
  const devices = useAppStore((s) => s.devices);
  const clearAllUserData = useAppStore((s) => s.clearAllUserData);

  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customModel, setCustomModel] = useState("");
  const [scannedPorts, setScannedPorts] = useState<string[]>([]);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleTest = async (providerId: string) => {
    const prov = providers.find((p) => p.id === providerId);
    if (!prov) return;
    setTestingId(providerId);
    const res = await testProviderConnection(prov, keyDrafts[providerId]?.trim() || undefined);
    updateProviderConfig(providerId, {
      lastTestStatus: res.ok ? "ok" : "error",
      lastTestLatencyMs: res.latencyMs,
      lastTestMessage: res.message,
    });
    setTestingId(null);
  };

  const handleExportReport = () => {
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
      `## 二、已沉淀 Bug 图谱记录`,
      ...bugs.map(
        (b) =>
          `### [${b.status.toUpperCase()}] ${b.title}（复现 ×${b.recurrenceCount}）\n- 现象：${b.symptom}\n- 根因：${b.rootCause}\n- 解法：${b.solution}`
      ),
    ].join("\n");
    triggerDownload("embedded-mentor-growth-report.md", md, "text/markdown;charset=utf-8");
  };

  const handleExportGraphJson = () => {
    triggerDownload(
      "embedded-mentor-bug-graph.json",
      JSON.stringify({ bugs, knowledgeNodes }, null, 2),
      "application/json"
    );
  };

  const handleExportDevicesCsv = () => {
    const header = "型号,类别,数量,接口,电平,驱动状态,备注";
    const rows = devices.map(
      (d) =>
        `"${d.model}","${d.category}",${d.quantity},"${d.interfaceType}","${d.voltageLevel}","${d.driverStatus}","${d.notes}"`
    );
    triggerDownload("embedded-mentor-devices.csv", [header, ...rows].join("\n"), "text/csv;charset=utf-8");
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
              ? "API Key 通过 Windows 系统凭据管理器加密存储，绝不明文落盘。"
              : "当前为浏览器预览模式，打包桌面端后自动使用 Windows 凭据管理器加密存储。"}
          </p>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {providers.map((prov) => (
              <section
                key={prov.id}
                className={`blueprint-card space-y-3.5 p-5 ${
                  prov.isPrimary ? "border-[var(--accent)]" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h2 className="sub-title m-0">{prov.name}</h2>
                    {prov.isPrimary && (
                      <span className="font-mono-data text-[13px] text-[var(--accent)]">
                        当前主用
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setPrimaryProvider(prov.id)}
                    disabled={prov.isPrimary}
                    className="btn-ghost"
                  >
                    {prov.isPrimary ? "已启用" : "设为主供应商"}
                  </button>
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
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={keyDrafts[prov.id] ?? ""}
                      onChange={(e) =>
                        setKeyDrafts((s) => ({ ...s, [prov.id]: e.target.value }))
                      }
                      placeholder={
                        prov.hasKey ? `已保存：${prov.maskedKey}` : "输入 API Key..."
                      }
                      className="font-mono-data flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                    />
                    <button
                      onClick={async () => {
                        if (!keyDrafts[prov.id]?.trim()) return;
                        await saveProviderSecret(prov.id, keyDrafts[prov.id]);
                        setKeyDrafts((s) => ({ ...s, [prov.id]: "" }));
                      }}
                      className="btn-secondary"
                    >
                      保存
                    </button>
                    {prov.hasKey && (
                      <button
                        onClick={() => void clearProviderSecret(prov.id)}
                        className="btn-ghost"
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
                    onChange={(e) =>
                      updateProviderConfig(prov.id, { model: e.target.value })
                    }
                    placeholder="模型名"
                    className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
                  />
                  <datalist id={`models-${prov.id}`}>
                    {prov.availableModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <input
                    value={prov.baseUrl}
                    onChange={(e) =>
                      updateProviderConfig(prov.id, { baseUrl: e.target.value })
                    }
                    placeholder="接口地址"
                    className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
                  />
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-[13px]">
                  <span className="font-mono-data text-[var(--text-secondary)]">
                    {prov.monthlyTokens.toLocaleString()} tok · ¥{prov.estimatedCostCny.toFixed(2)}
                  </span>
                  <button
                    onClick={() => void handleTest(prov.id)}
                    disabled={testingId === prov.id}
                    className="btn-ghost"
                  >
                    <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>{testingId === prov.id ? "测试中..." : "测试连接"}</span>
                  </button>
                </div>

                {prov.lastTestMessage && (
                  <div
                    className="flex items-center gap-2 text-[13px]"
                    style={{
                      color:
                        prov.lastTestStatus === "ok"
                          ? "var(--status-pass)"
                          : "var(--status-fail)",
                    }}
                  >
                    {prov.lastTestStatus === "ok" ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    <span>{prov.lastTestMessage}</span>
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* 自定义供应商：本页唯一橙色主按钮 */}
          <section className="blueprint-card space-y-4 p-5">
            <h2 className="section-title m-0">添加自定义供应商</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="供应商名称"
                className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
              <input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://.../v1"
                className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
              />
              <input
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="模型名"
                className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
              />
              <button
                onClick={() => {
                  if (!customName.trim() || !customUrl.trim()) return;
                  addCustomProvider(
                    customName.trim(),
                    customUrl.trim(),
                    customModel.trim() || "gpt-4o-mini"
                  );
                  setCustomName("");
                  setCustomUrl("");
                  setCustomModel("");
                }}
                className="btn-primary"
              >
                <Plus className="h-4 w-4" />
                <span>添加供应商</span>
              </button>
            </div>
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
                className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={async () => {
                const list = await nativeListSerialPorts();
                setScannedPorts(list.map((p) => p.label));
              }}
              className="btn-primary"
            >
              <Terminal className="h-4 w-4" />
              <span>扫描本机串口</span>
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
          {scannedPorts.length > 0 && (
            <div className="font-mono-data text-[13px] text-[var(--text-secondary)]">
              检测到端口：{scannedPorts.join(" ｜ ")}
            </div>
          )}
        </section>
      )}

      {/* 3. 知识库同步 */}
      {settingsTab === "knowledge-sync" && (
        <section className="blueprint-card max-w-2xl space-y-5 p-5">
          <h2 className="section-title m-0">公共知识库同步</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">当前版本</span>
              <span className="font-mono-data">v{kbVersion}</span>
            </div>
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">本地条目数</span>
              <span className="font-mono-data">{knowledgeDocs.length} 篇</span>
            </div>
            <div className="flex justify-between py-3">
              <span className="text-[var(--text-secondary)]">上次同步</span>
              <span className="font-mono-data">{kbLastSyncAt}</span>
            </div>
          </div>
          <button onClick={syncPublicKnowledge} className="btn-primary">
            <RefreshCw className="h-4 w-4" />
            <span>立即检查增量同步</span>
          </button>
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
                className={
                  theme === m
                    ? "btn-primary"
                    : "btn-secondary"
                }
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
            <button onClick={handleExportReport} className="btn-primary">
              <Download className="h-4 w-4" />
              <span>导出成长报告 (.md)</span>
            </button>
            <button onClick={handleExportGraphJson} className="btn-secondary">
              <Download className="h-4 w-4" />
              <span>导出 Bug 图谱 (.json)</span>
            </button>
            <button onClick={handleExportDevicesCsv} className="btn-secondary">
              <Download className="h-4 w-4" />
              <span>导出器件仓 (.csv)</span>
            </button>
          </div>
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
                  此操作将删除本机所有项目、任务、Bug 图谱、能力快照、器件仓与对话记录，恢复到全新出厂空状态（公共知识库与模型供应商预设保留）。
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
