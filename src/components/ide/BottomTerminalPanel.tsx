import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Plug,
  PlugZap,
  RefreshCw,
  Send,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { parseCompilerDiagnostics } from "@/lib/judge";
import {
  nativeListSerialPorts,
  nativeListenSerial,
  nativeSerialClose,
  nativeSerialOpen,
  nativeSerialSaveLog,
  nativeSerialSend,
  type SerialPortInfo,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type { Project } from "@/types/models";

export type BottomTabId = "serial" | "build" | "judge";

export function BottomTerminalPanel({
  project,
  activeTab,
  onTabChange,
  buildOutput,
  expectation,
  onExpectationChange,
  expectationUseRegex = false,
  onExpectationUseRegexChange,
  onRunJudge,
  autoSedimentNotice,
  onJumpToFileLine,
  collapsed = false,
  onToggleCollapse,
}: {
  project: Project;
  activeTab: BottomTabId;
  onTabChange: (tab: BottomTabId) => void;
  buildOutput: string;
  expectation: string;
  onExpectationChange: (v: string) => void;
  expectationUseRegex?: boolean;
  onExpectationUseRegexChange?: (v: boolean) => void;
  onRunJudge: () => void;
  autoSedimentNotice: string;
  onJumpToFileLine: (file: string, line: number, col?: number) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const serialLogBuffer = useAppStore((s) => s.serialLogBuffer);
  const setSerialLogBuffer = useAppStore((s) => s.setSerialLogBuffer);
  const appendSerialLog = useAppStore((s) => s.appendSerialLog);
  const lastJudgeEvidence = useAppStore((s) => s.lastJudgeEvidence);
  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const updateHardwareStatus = useAppStore((s) => s.updateHardwareStatus);

  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [selectedPort, setSelectedPort] = useState(
    project.profile.serialPort || hardwareStatus.serialPort || ""
  );
  const [baudRate, setBaudRate] = useState(
    project.profile.baudRate || hardwareStatus.baudRate || 115200
  );
  const [isOpen, setIsOpen] = useState(false);
  const [serialBusy, setSerialBusy] = useState(false);
  const [serialError, setSerialError] = useState("");
  const [txInput, setTxInput] = useState("");
  const [appendCrlf, setAppendCrlf] = useState(true);
  const [saveTip, setSaveTip] = useState("");

  const logEndRef = useRef<HTMLDivElement | null>(null);

  const diagnostics = useMemo(
    () => parseCompilerDiagnostics(buildOutput),
    [buildOutput]
  );

  const missingCmdHint = useMemo(() => {
    if (!buildOutput) return "";
    if (/不是内部或外部命令|not recognized as an internal or external command|command not found/i.test(buildOutput)) {
      const m = buildOutput.match(/['"]?([a-zA-Z0-9._-]+)['"]?\s*(?:不是内部或外部命令|is not recognized)/i);
      const bin = m?.[1] || project.profile.buildCmd.split(/\s+/)[0] || "构建工具";
      return `系统 PATH 中未找到「${bin}」。请先安装对应工具链（如 ESP-IDF / Keil / CMake / PlatformIO）并配置环境变量，或在终端中先激活工具链环境。`;
    }
    return "";
  }, [buildOutput, project.profile.buildCmd]);

  const refreshPorts = async (showFeedback = false) => {
    setSerialError("");
    try {
      const list = await nativeListSerialPorts();
      setPorts(list);
      if (list.length > 0 && !list.some((p) => p.name === selectedPort)) {
        setSelectedPort(list[0].name);
      }
      if (showFeedback) {
        setSaveTip(
          list.length > 0
            ? `检测到 ${list.length} 个串口：${list.map((p) => p.name).join(", ")}`
            : "当前未检测到可用物理串口"
        );
        window.setTimeout(() => setSaveTip(""), 3000);
      }
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void refreshPorts();
    let unlisten: (() => void) | null = null;
    void nativeListenSerial(
      (chunk) => appendSerialLog(chunk),
      (err) => {
        setSerialError(err);
        setIsOpen(false);
        updateHardwareStatus({ serialConnected: false });
      }
    ).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!collapsed) {
      logEndRef.current?.scrollIntoView({ behavior: "auto" });
    }
  }, [serialLogBuffer, buildOutput, activeTab, collapsed]);

  const handleToggleSerial = async () => {
    if (serialBusy) return;
    setSerialError("");
    setSerialBusy(true);
    try {
      if (isOpen) {
        await nativeSerialClose();
        setIsOpen(false);
        updateHardwareStatus({ serialConnected: false });
        return;
      }
      if (!selectedPort.trim()) {
        setSerialError("未检测到可用串口，请接入硬件开发板后点击刷新按钮。");
        return;
      }
      await nativeSerialOpen(selectedPort, baudRate);
      setIsOpen(true);
      updateHardwareStatus({
        serialConnected: true,
        serialPort: selectedPort,
        baudRate,
        mode: "live",
      });
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : String(err));
    } finally {
      setSerialBusy(false);
    }
  };

  const handleSendTx = async () => {
    if (!txInput) return;
    const payload = appendCrlf ? `${txInput}\r\n` : txInput;
    try {
      await nativeSerialSend(payload);
      appendSerialLog(`\n[TX] ${txInput}\n`);
      setTxInput("");
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveLog = async () => {
    if (!serialLogBuffer.trim()) return;
    setSerialError("");
    try {
      const savedPath = await nativeSerialSaveLog(project.name, serialLogBuffer);
      setSaveTip(`日志已落盘：${savedPath}`);
      window.setTimeout(() => setSaveTip(""), 4000);
    } catch (err) {
      setSerialError(`保存串口日志失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSelectTab = (tab: BottomTabId) => {
    onTabChange(tab);
    if (collapsed && onToggleCollapse) {
      onToggleCollapse();
    }
  };

  return (
    <section className="flex h-full flex-col overflow-hidden bg-[var(--bg-surface)]">
      {/* 底部面板标签栏 */}
      <div className="flex h-[36px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-3">
        <div className="flex h-full items-center gap-1">
          {(
            [
              ["serial", `串口监视器${isOpen ? " ●" : ""}`],
              ["build", `构建输出${diagnostics.length > 0 ? ` (${diagnostics.length})` : ""}`],
              ["judge", `日志判卷${lastJudgeEvidence ? ` · ${lastJudgeEvidence.verdict}` : ""}`],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => handleSelectTab(id)}
                className={`flex h-full cursor-pointer items-center border-b-2 px-3 text-[13px] transition-colors ${
                  active
                    ? "border-b-[var(--accent)] font-semibold text-[var(--accent)]"
                    : "border-b-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[12.5px]">
          {saveTip && <span className="text-[var(--status-pass)]">{saveTip}</span>}
          {serialError && <span className="text-[var(--status-fail)]">{serialError}</span>}
          {onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              title={collapsed ? "展开底部面板" : "收起底部面板"}
              className="btn-ghost !p-1"
            >
              {collapsed ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 面板内容区 */}
      {!collapsed && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Tab 1: 真实串口监视器 */}
          {activeTab === "serial" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 text-[12.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedPort}
                    onChange={(e) => setSelectedPort(e.target.value)}
                    className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[12.5px]"
                  >
                    {ports.length === 0 ? (
                      <option value={selectedPort}>
                        {selectedPort || "未检测到串口（点击刷新）"}
                      </option>
                    ) : (
                      ports.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.label}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    onClick={() => void refreshPorts(true)}
                    title="刷新串口"
                    className="btn-ghost !p-1"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={baudRate}
                    onChange={(e) => setBaudRate(Number(e.target.value))}
                    className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[12.5px]"
                  >
                    {[9600, 57600, 115200, 230400, 460800, 921600].map((b) => (
                      <option key={b} value={b}>
                        {b} bps
                      </option>
                    ))}
                  </select>
                  <button onClick={() => void handleToggleSerial()} className="btn-secondary !py-1">
                    {isOpen ? (
                      <PlugZap className="h-3.5 w-3.5 text-[var(--status-pass)]" />
                    ) : (
                      <Plug className="h-3.5 w-3.5" />
                    )}
                    <span>{isOpen ? "断开串口" : "打开串口"}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button onClick={() => void handleSaveLog()} className="btn-ghost !py-1">
                    <Download className="h-3.5 w-3.5" />
                    <span>日志落盘</span>
                  </button>
                  <button onClick={() => setSerialLogBuffer("")} className="btn-ghost !py-1">
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>清空</span>
                  </button>
                </div>
              </div>

              <textarea
                value={serialLogBuffer}
                onChange={(e) => setSerialLogBuffer(e.target.value)}
                placeholder="连接串口后实时输出日志，或直接在此粘贴串口/崩溃日志后点击「机器判卷」..."
                className="font-mono-data min-h-0 flex-1 w-full resize-none border-none bg-[var(--bg-code)] p-3 text-[13px] leading-relaxed text-[var(--text-primary)] outline-none"
              />

              <div className="flex shrink-0 items-center gap-2 border-t border-[var(--border-default)] px-3 py-1.5">
                <input
                  value={txInput}
                  onChange={(e) => setTxInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSendTx();
                    }
                  }}
                  placeholder="向串口发送指令..."
                  className="font-mono-data flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                />
                <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={appendCrlf}
                    onChange={(e) => setAppendCrlf(e.target.checked)}
                  />
                  <span>CRLF</span>
                </label>
                <button onClick={() => void handleSendTx()} className="btn-secondary !py-1">
                  <Send className="h-3.5 w-3.5" />
                  <span>发送</span>
                </button>
              </div>
              <div ref={logEndRef} />
            </div>
          )}

          {/* Tab 2: 构建输出 + 错误行点击跳转到编辑器 */}
          {activeTab === "build" && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
              {missingCmdHint && (
                <div className="mb-2.5 flex shrink-0 items-start gap-2 rounded-[var(--radius-xs)] border border-[var(--status-warn)]/40 bg-[var(--status-warn-soft)] px-3 py-2 text-[13px] text-[var(--text-primary)]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]" />
                  <span>{missingCmdHint}</span>
                </div>
              )}

              {diagnostics.length > 0 && (
                <div className="mb-2 max-h-28 shrink-0 divide-y divide-[var(--border-subtle)] overflow-y-auto border-b border-[var(--border-default)] pb-1">
                  {diagnostics.map((d, idx) => (
                    <button
                      key={idx}
                      onClick={() => onJumpToFileLine(d.file, d.line, d.col)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 py-1.5 text-left text-[13px] hover:bg-[var(--bg-subtle)]"
                    >
                      <span className="truncate">
                        <span
                          className="font-mono-data mr-2 font-semibold"
                          style={{
                            color:
                              d.severity === "error"
                                ? "var(--status-fail)"
                                : "var(--status-warn)",
                          }}
                        >
                          [{d.severity.toUpperCase()}]
                        </span>
                        <span className="font-mono-data mr-2 text-[var(--accent)] underline">
                          {d.file}:{d.line}:{d.col}
                        </span>
                        <span className="text-[var(--text-primary)]">{d.message}</span>
                      </span>
                      <span className="shrink-0 text-[var(--text-muted)]">点击跳转 →</span>
                    </button>
                  ))}
                </div>
              )}

              <pre className="font-mono-data m-0 min-h-0 flex-1 overflow-y-auto rounded-[var(--radius-xs)] bg-[var(--bg-code)] p-3 text-[13px] leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
                {buildOutput || "// 点击上方工具栏「编译」或「烧录」，实时输出与错误定位将显示在此处。"}
              </pre>
              <div ref={logEndRef} />
            </div>
          )}

          {/* Tab 3: 机器判卷 */}
          {activeTab === "judge" && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[13px] text-[var(--text-secondary)]">期望验收标志：</span>
                <input
                  value={expectation}
                  onChange={(e) => onExpectationChange(e.target.value)}
                  className="font-mono-data min-w-[200px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                />
                {onExpectationUseRegexChange && (
                  <label
                    className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] select-none"
                    title="默认按字面量精确匹配（如 [VERIFY_PASS]），勾选后按正则表达式匹配"
                  >
                    <input
                      type="checkbox"
                      checked={expectationUseRegex}
                      onChange={(e) => onExpectationUseRegexChange(e.target.checked)}
                    />
                    <span>正则模式</span>
                  </label>
                )}
                <button onClick={onRunJudge} className="btn-secondary !py-1">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>重新判卷</span>
                </button>
              </div>

              {lastJudgeEvidence ? (
                <div
                  className="rounded-[var(--radius-xs)] border-l-[3px] bg-[var(--bg-subtle)] p-3.5"
                  style={{
                    borderLeftColor:
                      lastJudgeEvidence.verdict === "PASS"
                        ? "var(--status-pass)"
                        : lastJudgeEvidence.verdict === "FAIL"
                        ? "var(--status-fail)"
                        : "var(--status-warn)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono-data text-[14.5px] font-semibold">
                      {lastJudgeEvidence.verdict === "PASS" ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-[var(--status-pass)]" />
                      ) : (
                        <XCircle className="h-4.5 w-4.5 text-[var(--status-fail)]" />
                      )}
                      <span>判定结果：{lastJudgeEvidence.verdict}</span>
                      {lastJudgeEvidence.fileLine && (
                        <button
                          onClick={() => {
                            const [f, ln] = lastJudgeEvidence.fileLine!.split(":");
                            onJumpToFileLine(f, Number(ln) || 1);
                          }}
                          className="cursor-pointer border-none bg-transparent p-0 font-mono-data text-[13px] font-normal text-[var(--accent)] underline"
                        >
                          跳转 {lastJudgeEvidence.fileLine}
                        </button>
                      )}
                    </div>
                    {autoSedimentNotice && (
                      <span className="text-[12.5px] font-medium text-[var(--accent)]">
                        {autoSedimentNotice}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed">
                    {lastJudgeEvidence.summary}
                  </p>
                  {lastJudgeEvidence.registers && (
                    <div className="mt-2 flex flex-wrap gap-3 font-mono-data text-[12.5px] text-[var(--text-secondary)]">
                      {Object.entries(lastJudgeEvidence.registers).map(([k, v]) => (
                        <span key={k}>
                          {k}={v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-3 text-[13.5px] text-[var(--text-muted)]">
                  尚未执行判卷。点击右上角「机器判卷」，将对当前串口监视器中的日志自动判定 PASS / FAIL / TIMEOUT，并在 FAIL 时自动沉淀进错题图谱与次日计划。
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
