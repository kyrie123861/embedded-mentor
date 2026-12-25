import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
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
  onRunJudge,
  autoSedimentNotice,
  onJumpToFileLine,
}: {
  project: Project;
  activeTab: BottomTabId;
  onTabChange: (tab: BottomTabId) => void;
  buildOutput: string;
  expectation: string;
  onExpectationChange: (v: string) => void;
  onRunJudge: () => void;
  autoSedimentNotice: string;
  onJumpToFileLine: (file: string, line: number, col?: number) => void;
}) {
  const serialLogBuffer = useAppStore((s) => s.serialLogBuffer);
  const setSerialLogBuffer = useAppStore((s) => s.setSerialLogBuffer);
  const appendSerialLog = useAppStore((s) => s.appendSerialLog);
  const lastJudgeEvidence = useAppStore((s) => s.lastJudgeEvidence);
  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const updateHardwareStatus = useAppStore((s) => s.updateHardwareStatus);

  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [selectedPort, setSelectedPort] = useState(
    project.profile.serialPort || hardwareStatus.serialPort || "COM4"
  );
  const [baudRate, setBaudRate] = useState(
    project.profile.baudRate || hardwareStatus.baudRate || 115200
  );
  const [isOpen, setIsOpen] = useState(false);
  const [serialError, setSerialError] = useState("");
  const [txInput, setTxInput] = useState("");
  const [appendCrlf, setAppendCrlf] = useState(true);
  const [saveTip, setSaveTip] = useState("");

  const logEndRef = useRef<HTMLDivElement | null>(null);

  const diagnostics = useMemo(
    () => parseCompilerDiagnostics(buildOutput),
    [buildOutput]
  );

  const refreshPorts = async () => {
    try {
      const list = await nativeListSerialPorts();
      setPorts(list);
      if (list.length > 0 && !list.some((p) => p.name === selectedPort)) {
        setSelectedPort(list[0].name);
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
    logEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [serialLogBuffer, buildOutput, activeTab]);

  const handleToggleSerial = async () => {
    setSerialError("");
    if (isOpen) {
      await nativeSerialClose();
      setIsOpen(false);
      updateHardwareStatus({ serialConnected: false });
      return;
    }
    try {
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
    const savedPath = await nativeSerialSaveLog(project.name, serialLogBuffer);
    setSaveTip(`日志已落盘：${savedPath}`);
    window.setTimeout(() => setSaveTip(""), 4000);
  };

  return (
    <section className="blueprint-card flex flex-col overflow-hidden">
      {/* 底部面板标签栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => onTabChange("serial")}
            className={
              activeTab === "serial"
                ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)] !py-1"
                : "btn-ghost !py-1"
            }
          >
            串口监视器 {isOpen ? "●" : ""}
          </button>
          <button
            onClick={() => onTabChange("build")}
            className={
              activeTab === "build"
                ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)] !py-1"
                : "btn-ghost !py-1"
            }
          >
            构建输出 {diagnostics.length > 0 ? `(${diagnostics.length})` : ""}
          </button>
          <button
            onClick={() => onTabChange("judge")}
            className={
              activeTab === "judge"
                ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)] !py-1"
                : "btn-ghost !py-1"
            }
          >
            日志判卷{" "}
            {lastJudgeEvidence ? `· ${lastJudgeEvidence.verdict}` : ""}
          </button>
        </div>

        <div className="flex items-center gap-2 text-[13px]">
          {saveTip && <span className="text-[var(--status-pass)]">{saveTip}</span>}
          {serialError && <span className="text-[var(--status-fail)]">{serialError}</span>}
        </div>
      </div>

      {/* Tab 1: 真实串口监视器 */}
      {activeTab === "serial" && (
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
              >
                {ports.length === 0 ? (
                  <option value={selectedPort}>{selectedPort}</option>
                ) : (
                  ports.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.label}
                    </option>
                  ))
                )}
              </select>
              <button onClick={() => void refreshPorts()} title="刷新串口" className="btn-ghost !p-1.5">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <select
                value={baudRate}
                onChange={(e) => setBaudRate(Number(e.target.value))}
                className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
              >
                {[9600, 57600, 115200, 230400, 460800, 921600].map((b) => (
                  <option key={b} value={b}>
                    {b} bps
                  </option>
                ))}
              </select>
              <button onClick={() => void handleToggleSerial()} className="btn-secondary !py-1">
                {isOpen ? <PlugZap className="h-3.5 w-3.5 text-[var(--status-pass)]" /> : <Plug className="h-3.5 w-3.5" />}
                <span>{isOpen ? "断开串口" : "打开串口"}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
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

          {/* 实时串口日志（也支持直接粘贴手动测试） */}
          <textarea
            rows={7}
            value={serialLogBuffer}
            onChange={(e) => setSerialLogBuffer(e.target.value)}
            placeholder="连接串口后实时输出日志，或直接在此粘贴串口/崩溃日志后点击「机器判卷」..."
            className="font-mono-data w-full border-none bg-[var(--bg-code)] p-3.5 text-[13px] leading-relaxed outline-none"
          />

          {/* 发送框 */}
          <div className="flex items-center gap-2 border-t border-[var(--border-default)] px-4 py-2">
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
              className="font-mono-data flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
            />
            <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={appendCrlf}
                onChange={(e) => setAppendCrlf(e.target.checked)}
              />
              <span>CRLF</span>
            </label>
            <button onClick={() => void handleSendTx()} className="btn-secondary !py-1.5">
              <Send className="h-3.5 w-3.5" />
              <span>发送</span>
            </button>
          </div>
          <div ref={logEndRef} />
        </div>
      )}

      {/* Tab 2: 构建输出 + 错误行点击跳转到编辑器 */}
      {activeTab === "build" && (
        <div className="space-y-3 p-4">
          {diagnostics.length > 0 && (
            <div className="divide-y divide-[var(--border-subtle)] border-b border-[var(--border-default)] pb-2">
              {diagnostics.map((d, idx) => (
                <button
                  key={idx}
                  onClick={() => onJumpToFileLine(d.file, d.line, d.col)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 py-2 text-left text-[13px] hover:bg-[var(--bg-subtle)]"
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
          <pre className="font-mono-data max-h-56 overflow-y-auto bg-[var(--bg-code)] p-3.5 text-[13px] whitespace-pre-wrap">
            {buildOutput || "// 点击上方工具栏「编译」或「烧录」，实时输出与错误定位将显示在此处。"}
          </pre>
          <div ref={logEndRef} />
        </div>
      )}

      {/* Tab 3: 机器判卷（与串口日志实时打通，FAIL 自动沉淀进 Bug 图谱） */}
      {activeTab === "judge" && (
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13px] text-[var(--text-secondary)]">期望验收标志：</span>
            <input
              value={expectation}
              onChange={(e) => onExpectationChange(e.target.value)}
              className="font-mono-data min-w-[200px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px]"
            />
            <button onClick={onRunJudge} className="btn-secondary">
              <Terminal className="h-4 w-4" />
              <span>重新判卷</span>
            </button>
          </div>

          {lastJudgeEvidence ? (
            <div
              className="border-l-[3px] bg-[var(--bg-subtle)] p-4"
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
                <div className="flex items-center gap-2 font-mono-data text-[15px] font-semibold">
                  {lastJudgeEvidence.verdict === "PASS" ? (
                    <CheckCircle2 className="h-5 w-5 text-[var(--status-pass)]" />
                  ) : (
                    <XCircle className="h-5 w-5 text-[var(--status-fail)]" />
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
                  <span className="text-[13px] font-medium text-[var(--accent)]">
                    {autoSedimentNotice}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[14px]">{lastJudgeEvidence.summary}</p>
              {lastJudgeEvidence.registers && (
                <div className="mt-2 flex flex-wrap gap-3 font-mono-data text-[13px] text-[var(--text-secondary)]">
                  {Object.entries(lastJudgeEvidence.registers).map(([k, v]) => (
                    <span key={k}>
                      {k}={v}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-4 text-[14px] text-[var(--text-muted)]">
              尚未执行判卷。点击右上角「机器判卷」，将对当前串口监视器中的日志自动判定 PASS / FAIL / TIMEOUT，并在 FAIL 时自动沉淀进 Bug 图谱与次日计划。
            </div>
          )}
        </div>
      )}
    </section>
  );
}
