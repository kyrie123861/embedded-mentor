import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Pencil,
  Play,
  Plus,
  Square,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BottomTerminalPanel,
  type BottomTabId,
} from "@/components/ide/BottomTerminalPanel";
import {
  CodeWorkspace,
  type CodeWorkspaceHandle,
  type EditorJumpTarget,
} from "@/components/ide/CodeWorkspace";
import { judgeSerialLog } from "@/lib/judge";
import { nativeCancelCommand, nativeRunCommand } from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";

const BOTTOM_HEIGHT_KEY = "em_ide_bottom_height";

export function WorkbenchPage() {
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveProject = useAppStore((s) => s.setActiveProject);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const updateProjectPath = useAppStore((s) => s.updateProjectPath);
  const updateProjectCommands = useAppStore((s) => s.updateProjectCommands);
  const milestones = useAppStore((s) => s.milestones);
  const addMilestone = useAppStore((s) => s.addMilestone);
  const updateMilestone = useAppStore((s) => s.updateMilestone);
  const deleteMilestone = useAppStore((s) => s.deleteMilestone);
  const tasks = useAppStore((s) => s.tasks);
  const toggleTaskStatus = useAppStore((s) => s.toggleTaskStatus);
  const addTask = useAppStore((s) => s.addTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const bugs = useAppStore((s) => s.bugs);
  const serialLogBuffer = useAppStore((s) => s.serialLogBuffer);
  const setLastJudgeEvidence = useAppStore((s) => s.setLastJudgeEvidence);
  const setRecentBuildOutput = useAppStore((s) => s.setRecentBuildOutput);
  const addAuditLog = useAppStore((s) => s.addAuditLog);
  const addBug = useAppStore((s) => s.addBug);
  const recordLogPassReview = useAppStore((s) => s.recordLogPassReview);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const openProjectWizard = useAppStore((s) => s.openProjectWizard);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const projectMilestones = milestones
    .filter((m) => m.projectId === activeProject?.id)
    .sort((a, b) => a.order - b.order);
  const projectTasks = tasks.filter((t) => t.projectId === activeProject?.id);
  const projectBugs = bugs.filter((b) => b.projectId === activeProject?.id);

  const [viewMode, setViewMode] = useState<"ide" | "tasks">("ide");
  const [bottomTab, setBottomTab] = useState<BottomTabId>("serial");
  const [expectation, setExpectation] = useState("[VERIFY_PASS]");
  const [expectationUseRegex, setExpectationUseRegex] = useState(false);
  const [buildOutput, setBuildOutput] = useState("");
  const [isBuilding, setIsBuilding] = useState(false);
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [autoSedimentNotice, setAutoSedimentNotice] = useState("");
  const [jumpTarget, setJumpTarget] = useState<EditorJumpTarget | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskAccept, setNewTaskAccept] = useState("");
  const [newTaskMilestoneId, setNewTaskMilestoneId] = useState("");
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [editingMsId, setEditingMsId] = useState<string | null>(null);
  const [editMsTitle, setEditMsTitle] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskAccept, setEditTaskAccept] = useState("");
  const [editTaskMsId, setEditTaskMsId] = useState("");
  const [buildCmdDraft, setBuildCmdDraft] = useState("");
  const [flashCmdDraft, setFlashCmdDraft] = useState("");
  const [cmdSavedTip, setCmdSavedTip] = useState("");

  useEffect(() => {
    setBuildCmdDraft(activeProject?.profile.buildCmd ?? "");
    setFlashCmdDraft(activeProject?.profile.flashCmd ?? "");
  }, [activeProject?.id, activeProject?.profile.buildCmd, activeProject?.profile.flashCmd]);

  useEffect(() => {
    if (
      projectMilestones.length > 0 &&
      !projectMilestones.some((m) => m.id === newTaskMilestoneId)
    ) {
      setNewTaskMilestoneId(projectMilestones[0].id);
    }
  }, [projectMilestones, newTaskMilestoneId]);

  // 上下拖拽分栏状态 + 编辑器保存句柄
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const codeWorkspaceRef = useRef<CodeWorkspaceHandle | null>(null);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [bottomHeight, setBottomHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(BOTTOM_HEIGHT_KEY));
      return saved >= 120 && saved <= 540 ? saved : 240;
    } catch {
      return 240;
    }
  });

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const rect = splitContainerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const maxH = Math.max(180, rect.height - 150);
      const next = Math.min(maxH, Math.max(110, Math.round(rect.bottom - e.clientY)));
      setBottomHeight(next);
      if (bottomCollapsed) setBottomCollapsed(false);
    };
    const onUp = () => {
      setDraggingSplit(false);
      try {
        localStorage.setItem(BOTTOM_HEIGHT_KEY, String(bottomHeight));
      } catch {
        // ignore
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingSplit, bottomHeight, bottomCollapsed]);

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-4">
          <h1 className="page-title m-0">项目陪跑</h1>
        </div>
        <section className="blueprint-card flex flex-col items-start gap-4 p-8">
          <Terminal className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">尚未打开硬件工程</h2>
          <p className="max-w-xl text-[14px] leading-relaxed text-[var(--text-secondary)]">
            导入本地硬件工程文件夹后，这里将呈现你的文件树、内置代码编辑器、串口监视器与编译烧录工具栏。
          </p>
          <div className="flex gap-3">
            <button onClick={() => openProjectWizard("folder")} className="btn-primary">
              <Plus className="h-4 w-4" />
              <span>导入已有工程</span>
            </button>
            <button onClick={() => openProjectWizard("manual")} className="btn-secondary">
              手动新建项目
            </button>
          </div>
        </section>
      </div>
    );
  }

  const ensureSavedBeforeCommand = async (actionLabel: string): Promise<string | null> => {
    const ws = codeWorkspaceRef.current;
    if (!ws) return "";
    if (ws.isDraftWorkspace() || !activeProject.path.trim()) {
      setBuildOutput(
        `${actionLabel}已中止：当前工程尚未落盘到真实磁盘目录。请先在编辑器上方点击「绑定目录落盘」后再执行${actionLabel}。`
      );
      return null;
    }
    const saveRes = await ws.saveAllDirty();
    if (!saveRes.ok) {
      const detail = saveRes.failedFiles
        .map((f) => `- ${f.name}：${f.error}`)
        .join("\n");
      setBuildOutput(
        `${actionLabel}已中止：执行前自动保存修改文件失败（已保留未保存标记），请先处理以下保存错误：\n${detail}`
      );
      return null;
    }
    return saveRes.savedCount > 0
      ? `[保存] 已自动保存 ${saveRes.savedCount} 个修改文件。\n`
      : "";
  };

  const handleBuild = async () => {
    setIsBuilding(true);
    setBottomTab("build");
    setBottomCollapsed(false);
    try {
      const cmd = activeProject.profile.buildCmd.trim();
      if (!cmd) {
        setBuildOutput(
          "尚未配置构建命令。请点击右上角「任务与复盘」，在右侧「构建与烧录命令」中填写（如 cmake --build build / pio run / idf.py build）后再试。"
        );
        return;
      }
      const savePrefix = await ensureSavedBeforeCommand("编译");
      if (savePrefix === null) return;

      setBuildOutput(`${savePrefix}> ${cmd}\n`);
      const res = await nativeRunCommand(activeProject.path, cmd, {
        timeoutSecs: 180,
        onOutput: (_stream, chunk) => {
          setBuildOutput((prev) => prev + chunk);
        },
      });
      const combined = [res.stdout, res.stderr].filter(Boolean).join("\n");
      const finalOut =
        `${savePrefix}> ${cmd}\n${combined || (res.success ? "构建成功（无输出）" : `构建失败（退出码 ${res.exitCode}）`)}`;
      setBuildOutput(finalOut);
      setRecentBuildOutput(combined);
      addAuditLog({
        action: `编译项目「${activeProject.name}」`,
        riskLevel: "MEDIUM",
        proposer: "项目陪跑",
        confirmer: "用户触发",
        command: cmd,
        result: res.success ? "APPROVED_OK" : "APPROVED_FAIL",
      });
    } catch (err) {
      setBuildOutput(
        `编译执行异常：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsBuilding(false);
    }
  };

  const handleConfirmFlash = async () => {
    setGateModalOpen(false);
    setIsBuilding(true);
    setBottomTab("build");
    setBottomCollapsed(false);
    try {
      const cmd = activeProject.profile.flashCmd.trim();
      if (!cmd) {
        setBuildOutput("尚未配置烧录命令。请前往「任务与复盘」填写烧录命令后再执行。");
        return;
      }
      const savePrefix = await ensureSavedBeforeCommand("烧录");
      if (savePrefix === null) return;

      setBuildOutput(`${savePrefix}> ${cmd}\n`);
      const res = await nativeRunCommand(activeProject.path, cmd, {
        timeoutSecs: 180,
        onOutput: (_stream, chunk) => {
          setBuildOutput((prev) => prev + chunk);
        },
      });
      const combined = [res.stdout, res.stderr].filter(Boolean).join("\n");
      setBuildOutput(
        res.success
          ? `${savePrefix}> ${cmd}\n${combined}\n烧录命令已执行成功，可切换「串口监视器」观察实时输出。`
          : `${savePrefix}> ${cmd}\n${combined || `烧录失败（退出码 ${res.exitCode}）`}`
      );
      setRecentBuildOutput(combined);
      addAuditLog({
        action: `烧录固件至 ${activeProject.profile.chip}`,
        riskLevel: "HIGH",
        proposer: "项目陪跑",
        confirmer: "用户确认闸门",
        command: cmd,
        result: res.success ? "APPROVED_OK" : "APPROVED_FAIL",
      });
    } catch (err) {
      setBuildOutput(
        `烧录执行异常：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsBuilding(false);
    }
  };

  const handleCancelBuildOrFlash = async () => {
    try {
      await nativeCancelCommand();
    } catch {
      // ignore
    }
  };

  const handleRejectFlash = () => {
    setGateModalOpen(false);
    addAuditLog({
      action: `烧录固件至 ${activeProject.profile.chip}`,
      riskLevel: "HIGH",
      proposer: "项目陪跑",
      confirmer: "用户拒绝",
      command: activeProject.profile.flashCmd || "flash",
      result: "REJECTED",
    });
  };

  const handleRunJudge = () => {
    setBottomTab("judge");
    setBottomCollapsed(false);
    const { evidence, suggestedKnowledgeIds } = judgeSerialLog(serialLogBuffer, expectation, {
      useRegex: expectationUseRegex,
    });
    setLastJudgeEvidence(evidence);

    if (evidence.verdict === "FAIL") {
      addBug({
        projectId: activeProject.id,
        title: `${evidence.signature ?? "运行时异常"} · ${evidence.fileLine ?? activeProject.profile.chip}`,
        symptom: evidence.summary,
        logEvidence: evidence.rawExcerpt,
        rootCause: evidence.registers?.BFAR
          ? `寄存器解码命中 ${evidence.registers.CFSR_BITS ?? "HardFault"}，BFAR=${evidence.registers.BFAR}`
          : "串口日志触发崩溃签名，已自动沉淀至错题图谱并生成补强计划",
        solution: "结合专家诊断与手册出处修改源码后，重编译烧录并复测至 PASS",
        status: "open",
        recurrenceCount: 1,
        knowledgeNodeIds: suggestedKnowledgeIds,
      });
      setAutoSedimentNotice("已沉淀入图谱 · FSRS 评 Again（到期日提前）");
    } else if (evidence.verdict === "PASS") {
      recordLogPassReview(activeProject.id);
      setAutoSedimentNotice("判定 PASS · FSRS 评 Good（复习间隔拉长）");
    } else {
      setAutoSedimentNotice("");
    }
  };

  const handleJumpToFileLine = (file: string, line: number, col?: number) => {
    setViewMode("ide");
    setJumpTarget({ file, line, col, seq: Date.now() });
  };

  const handleAddTask = () => {
    if (!newTaskTitle.trim()) return;
    addTask({
      projectId: activeProject.id,
      milestoneId: newTaskMilestoneId || projectMilestones[0]?.id || "",
      title: newTaskTitle.trim(),
      acceptanceCriteria: newTaskAccept.trim() || "串口输出期望标志且无崩溃签名",
      source: "manual",
      status: "todo",
    });
    setNewTaskTitle("");
    setNewTaskAccept("");
  };

  const handleAddMilestone = () => {
    if (!newMilestoneTitle.trim()) return;
    const created = addMilestone(activeProject.id, newMilestoneTitle.trim());
    if (!newTaskMilestoneId) setNewTaskMilestoneId(created.id);
    setNewMilestoneTitle("");
  };

  const doneMilestonesCount = projectMilestones.filter((m) => m.status === "done").length;
  const milestonePct =
    projectMilestones.length > 0
      ? Math.round((doneMilestonesCount / projectMilestones.length) * 100)
      : 0;

  const doneTasksCount = projectTasks.filter((t) => t.status === "done").length;
  const resolvedBugsCount = projectBugs.filter((b) => b.status === "resolved").length;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* 拖拽上下分栏时的全屏透明遮罩，防止 Monaco 抢占鼠标 */}
      {draggingSplit && <div className="fixed inset-0 z-50 cursor-row-resize" />}

      {/* 紧凑 IDE 顶部工具栏（Edge-to-Edge） */}
      <div className="flex h-[44px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <select
            value={activeProject.id}
            onChange={(e) => setActiveProject(e.target.value)}
            className="max-w-[220px] truncate rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13.5px] font-medium"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <span className="hidden font-mono-data text-[12.5px] text-[var(--text-muted)] md:inline">
            {activeProject.profile.chip}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => setViewMode(viewMode === "ide" ? "tasks" : "ide")}
            className="btn-ghost"
          >
            {viewMode === "ide" ? "任务与复盘" : "返回代码 IDE"}
          </button>
          <button onClick={() => void handleBuild()} disabled={isBuilding} className="btn-secondary">
            <Play className="h-3.5 w-3.5" />
            <span>{isBuilding ? "执行中..." : "编译"}</span>
          </button>
          {isBuilding && (
            <button
              onClick={() => void handleCancelBuildOrFlash()}
              className="btn-secondary text-[var(--status-fail)]"
              title="中止当前编译或烧录进程"
            >
              <Square className="h-3.5 w-3.5" />
              <span>取消</span>
            </button>
          )}
          <button
            onClick={() => setGateModalOpen(true)}
            disabled={isBuilding}
            className="btn-secondary"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>烧录</span>
          </button>
          <button onClick={handleRunJudge} className="btn-primary">
            <Terminal className="h-3.5 w-3.5" />
            <span>机器判卷</span>
          </button>
          <button
            onClick={() => deleteProject(activeProject.id)}
            title="删除当前项目"
            className="btn-ghost !p-1.5"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 主视图 1：全画幅可拖拽真 IDE 工作台 */}
      {viewMode === "ide" ? (
        <div
          ref={splitContainerRef}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {/* 上半区：文件树 + Monaco 编辑器 */}
          <div className="min-h-[140px] flex-1 overflow-hidden">
            <CodeWorkspace
              ref={codeWorkspaceRef}
              projectId={activeProject.id}
              projectName={activeProject.name}
              projectPath={activeProject.path}
              projectChip={activeProject.profile.chip}
              projectType={activeProject.projectType}
              jumpTarget={jumpTarget}
              onBindProjectPath={(newPath) => updateProjectPath(activeProject.id, newPath)}
            />
          </div>

          {/* 上下拖拽分隔条 */}
          <div
            className="split-handle-h"
            data-dragging={draggingSplit}
            onMouseDown={(e) => {
              e.preventDefault();
              setDraggingSplit(true);
            }}
            title="上下拖拽调整底部面板高度"
          />

          {/* 下半区：串口监视器 / 构建输出 / 机器判卷 */}
          <div
            style={{ height: bottomCollapsed ? "36px" : `${bottomHeight}px` }}
            className="shrink-0 overflow-hidden"
          >
            <BottomTerminalPanel
              project={activeProject}
              activeTab={bottomTab}
              onTabChange={setBottomTab}
              buildOutput={buildOutput}
              expectation={expectation}
              onExpectationChange={setExpectation}
              expectationUseRegex={expectationUseRegex}
              onExpectationUseRegexChange={setExpectationUseRegex}
              onRunJudge={handleRunJudge}
              autoSedimentNotice={autoSedimentNotice}
              onJumpToFileLine={handleJumpToFileLine}
              collapsed={bottomCollapsed}
              onToggleCollapse={() => setBottomCollapsed((c) => !c)}
            />
          </div>
        </div>
      ) : (
        /* 主视图 2：里程碑规划、任务拆解与复盘统计 */
        <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-8 py-6">
          <div className="mx-auto grid max-w-[1080px] grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              {/* 里程碑管理 */}
              <section className="blueprint-card space-y-4 p-5">
                <div className="flex items-baseline justify-between border-b border-[var(--border-default)] pb-3">
                  <div>
                    <h2 className="section-title m-0">项目里程碑</h2>
                    <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                      勾选里程碑下全部任务后自动完成并推进下一里程碑
                    </p>
                  </div>
                  <span className="font-mono-data text-[15px] font-semibold text-[var(--accent)]">
                    {doneMilestonesCount}/{projectMilestones.length} ({milestonePct}%)
                  </span>
                </div>

                {projectMilestones.length === 0 ? (
                  <div className="py-3 text-[13.5px] text-[var(--text-secondary)]">
                    暂无里程碑，请在下方新增阶段目标。
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {projectMilestones.map((ms) => {
                      const msTasks = projectTasks.filter((t) => t.milestoneId === ms.id);
                      const msDone = msTasks.filter((t) => t.status === "done").length;
                      return (
                        <div key={ms.id} className="flex items-center justify-between gap-3 py-2.5">
                          {editingMsId === ms.id ? (
                            <div className="flex flex-1 items-center gap-2">
                              <input
                                value={editMsTitle}
                                onChange={(e) => setEditMsTitle(e.target.value)}
                                className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13.5px]"
                              />
                              <button
                                onClick={() => {
                                  updateMilestone(ms.id, { title: editMsTitle });
                                  setEditingMsId(null);
                                }}
                                className="btn-primary !px-2 !py-1 text-[12px]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingMsId(null)}
                                className="btn-ghost !p-1"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className={`truncate text-[14px] font-medium ${
                                    ms.status === "done"
                                      ? "line-through text-[var(--text-muted)]"
                                      : ""
                                  }`}
                                >
                                  {ms.title}
                                </span>
                                {ms.isTemplate && (
                                  <span className="shrink-0 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                                    模板建议
                                  </span>
                                )}
                                <span className="shrink-0 font-mono-data text-[12px] text-[var(--text-muted)]">
                                  ({msDone}/{msTasks.length} 任务)
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span
                                  className="font-mono-data text-[12.5px]"
                                  style={{
                                    color:
                                      ms.status === "done"
                                        ? "var(--status-pass)"
                                        : ms.status === "in_progress"
                                        ? "var(--accent)"
                                        : "var(--text-muted)",
                                  }}
                                >
                                  {ms.status === "done"
                                    ? "已完成"
                                    : ms.status === "in_progress"
                                    ? "进行中"
                                    : "待开始"}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingMsId(ms.id);
                                    setEditMsTitle(ms.title);
                                  }}
                                  title="编辑里程碑"
                                  className="btn-ghost !p-1"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => deleteMilestone(ms.id)}
                                  title="删除里程碑"
                                  className="btn-ghost !p-1 hover:!text-[var(--status-fail)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2 border-t border-[var(--border-default)] pt-3">
                  <input
                    value={newMilestoneTitle}
                    onChange={(e) => setNewMilestoneTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleAddMilestone();
                    }}
                    placeholder="新增里程碑（如 M4 低功耗休眠与续航测试）..."
                    className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13.5px]"
                  />
                  <button onClick={handleAddMilestone} className="btn-secondary">
                    <Plus className="h-4 w-4" />
                    <span>添加里程碑</span>
                  </button>
                </div>
              </section>

              {/* 任务拆解与验收标准 */}
              <section className="blueprint-card space-y-5 p-5">
                <div>
                  <h2 className="section-title m-0">任务拆解与验收标准</h2>
                  <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                    {activeProject.goal}
                  </p>
                </div>
                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-default)]">
                  {projectTasks.length === 0 ? (
                    <div className="py-5 text-[13.5px] text-[var(--text-secondary)]">
                      暂无任务，可在下方添加并关联到对应里程碑。
                    </div>
                  ) : (
                    projectTasks.map((t) => {
                      const ms = projectMilestones.find((m) => m.id === t.milestoneId);
                      return (
                        <div key={t.id} className="py-3.5">
                          {editingTaskId === t.id ? (
                            <div className="space-y-2">
                              <input
                                value={editTaskTitle}
                                onChange={(e) => setEditTaskTitle(e.target.value)}
                                className="w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[14px]"
                              />
                              <div className="flex flex-wrap gap-2">
                                <input
                                  value={editTaskAccept}
                                  onChange={(e) => setEditTaskAccept(e.target.value)}
                                  placeholder="验收标准"
                                  className="font-mono-data min-w-[180px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                                />
                                {projectMilestones.length > 0 && (
                                  <select
                                    value={editTaskMsId}
                                    onChange={(e) => setEditTaskMsId(e.target.value)}
                                    className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px]"
                                  >
                                    {projectMilestones.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.title}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  onClick={() => {
                                    updateTask(t.id, {
                                      title: editTaskTitle,
                                      acceptanceCriteria: editTaskAccept,
                                      milestoneId: editTaskMsId,
                                    });
                                    setEditingTaskId(null);
                                  }}
                                  className="btn-primary !px-2.5 !py-1 text-[12.5px]"
                                >
                                  保存
                                </button>
                                <button
                                  onClick={() => setEditingTaskId(null)}
                                  className="btn-ghost !px-2 !py-1 text-[12.5px]"
                                >
                                  取消
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => toggleTaskStatus(t.id)}
                                  className="mt-0.5 cursor-pointer border-none bg-transparent p-0"
                                  title={t.status === "done" ? "取消完成" : "勾选完成"}
                                >
                                  {t.status === "done" ? (
                                    <CheckSquare className="h-4 w-4 text-[var(--status-pass)]" />
                                  ) : (
                                    <Square className="h-4 w-4 text-[var(--text-muted)]" />
                                  )}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      onClick={() => toggleTaskStatus(t.id)}
                                      className={`cursor-pointer text-[14.5px] font-medium ${
                                        t.status === "done"
                                          ? "line-through text-[var(--text-muted)]"
                                          : ""
                                      }`}
                                    >
                                      {t.title}
                                    </span>
                                    {ms && (
                                      <span className="rounded-[var(--radius-xs)] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono-data text-[11px] text-[var(--accent)]">
                                        {ms.title.split(" ")[0]}
                                      </span>
                                    )}
                                    {t.isTemplate && (
                                      <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                                        模板建议
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
                                    验收：{t.acceptanceCriteria}
                                  </div>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  onClick={() => {
                                    setEditingTaskId(t.id);
                                    setEditTaskTitle(t.title);
                                    setEditTaskAccept(t.acceptanceCriteria);
                                    setEditTaskMsId(t.milestoneId);
                                  }}
                                  title="编辑任务"
                                  className="btn-ghost !p-1"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => deleteTask(t.id)}
                                  title="删除任务"
                                  className="btn-ghost !p-1 hover:!text-[var(--status-fail)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="flex flex-wrap gap-2.5 border-t border-[var(--border-default)] pt-4">
                  <input
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="新增子任务..."
                    className="min-w-[180px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                  />
                  <input
                    value={newTaskAccept}
                    onChange={(e) => setNewTaskAccept(e.target.value)}
                    placeholder="验收标志"
                    className="font-mono-data w-40 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                  />
                  {projectMilestones.length > 0 && (
                    <select
                      value={newTaskMilestoneId}
                      onChange={(e) => setNewTaskMilestoneId(e.target.value)}
                      className="max-w-[180px] rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
                      title="选择所属里程碑"
                    >
                      {projectMilestones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <button onClick={handleAddTask} className="btn-secondary">
                    <Plus className="h-4 w-4" />
                    <span>添加</span>
                  </button>
                </div>
              </section>
            </div>

            <aside className="blueprint-card space-y-4 p-5 lg:col-span-4">
              <h2 className="section-title m-0">项目复盘统计</h2>
              <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
                <div className="flex justify-between py-3">
                  <span className="text-[var(--text-secondary)]">工程路径</span>
                  <span
                    title={activeProject.path || "未落盘草稿"}
                    className="font-mono-data max-w-[170px] truncate text-[13px]"
                  >
                    {activeProject.path || "未落盘草稿"}
                  </span>
                </div>
                <div className="flex justify-between py-3">
                  <span className="text-[var(--text-secondary)]">任务完成</span>
                  <span className="font-mono-data">
                    {doneTasksCount}/{projectTasks.length}
                  </span>
                </div>
                <div className="flex justify-between py-3">
                  <span className="text-[var(--text-secondary)]">Bug 闭环</span>
                  <span className="font-mono-data">
                    {resolvedBugsCount}/{projectBugs.length}
                  </span>
                </div>
              </div>
              <div className="space-y-2.5 border-t border-[var(--border-default)] pt-4">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  构建与烧录命令
                </div>
                <input
                  value={buildCmdDraft}
                  onChange={(e) => setBuildCmdDraft(e.target.value)}
                  placeholder="构建命令（如 cmake --build build）"
                  className="font-mono-data w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12.5px]"
                />
                <input
                  value={flashCmdDraft}
                  onChange={(e) => setFlashCmdDraft(e.target.value)}
                  placeholder="烧录命令（如 pio run -t upload）"
                  className="font-mono-data w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12.5px]"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[var(--status-pass)]">{cmdSavedTip}</span>
                  <button
                    onClick={() => {
                      updateProjectCommands(activeProject.id, buildCmdDraft, flashCmdDraft);
                      setCmdSavedTip("已保存命令");
                      window.setTimeout(() => setCmdSavedTip(""), 2000);
                    }}
                    className="btn-secondary !py-1 text-[12.5px]"
                  >
                    保存命令
                  </button>
                </div>
              </div>
              <button onClick={() => setActivePage("bug-graph")} className="btn-secondary w-full">
                前往错题图谱查看沉淀
              </button>
            </aside>
          </div>
        </div>
      )}

      {/* 高风险烧录安全闸门弹窗 */}
      {gateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-[var(--radius-sm)] border border-[var(--status-fail)] bg-[var(--bg-surface)] p-6">
            <div className="flex items-center gap-2 text-[var(--status-fail)]">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="section-title m-0 text-[var(--status-fail)]">高风险硬件烧录确认</h3>
            </div>
            <p className="mt-3 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              请确认板卡供电、接线与安全状态，执行结果将写入审计日志：
            </p>
            <div className="mt-3 rounded-[var(--radius-xs)] bg-[var(--bg-code)] p-3 font-mono-data text-[13px] break-all">
              {activeProject.profile.flashCmd || "未配置烧录命令"}
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button onClick={handleRejectFlash} className="btn-secondary">
                拒绝执行
              </button>
              <button
                onClick={handleConfirmFlash}
                className="btn-primary !border-[var(--status-fail)] !bg-[var(--status-fail)]"
              >
                确认烧录
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
