import { useState } from "react";
import {
  AlertTriangle,
  Play,
  Plus,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
import {
  BottomTerminalPanel,
  type BottomTabId,
} from "@/components/ide/BottomTerminalPanel";
import {
  CodeWorkspace,
  type EditorJumpTarget,
} from "@/components/ide/CodeWorkspace";
import { judgeSerialLog } from "@/lib/judge";
import { nativeRunCommand } from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";

export function WorkbenchPage() {
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveProject = useAppStore((s) => s.setActiveProject);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const tasks = useAppStore((s) => s.tasks);
  const toggleTaskStatus = useAppStore((s) => s.toggleTaskStatus);
  const addTask = useAppStore((s) => s.addTask);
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
  const projectTasks = tasks.filter((t) => t.projectId === activeProject?.id);
  const projectBugs = bugs.filter((b) => b.projectId === activeProject?.id);

  const [viewMode, setViewMode] = useState<"ide" | "tasks">("ide");
  const [bottomTab, setBottomTab] = useState<BottomTabId>("serial");
  const [expectation, setExpectation] = useState("[VERIFY_PASS]");
  const [buildOutput, setBuildOutput] = useState("");
  const [isBuilding, setIsBuilding] = useState(false);
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [autoSedimentNotice, setAutoSedimentNotice] = useState("");
  const [jumpTarget, setJumpTarget] = useState<EditorJumpTarget | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskAccept, setNewTaskAccept] = useState("");

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-4">
          <h1 className="page-title m-0">项目工作台</h1>
        </div>
        <section className="blueprint-card flex flex-col items-start gap-4 p-8">
          <Terminal className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">尚未打开硬件工程</h2>
          <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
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

  const handleBuild = async () => {
    setIsBuilding(true);
    setBottomTab("build");
    const cmd = activeProject.profile.buildCmd || "echo 通用工程未配置构建命令";
    const res = await nativeRunCommand(activeProject.path, cmd);
    const combined = [res.stdout, res.stderr].filter(Boolean).join("\n");
    setBuildOutput(combined);
    setRecentBuildOutput(combined);
    addAuditLog({
      action: `编译项目「${activeProject.name}」`,
      riskLevel: "MEDIUM",
      proposer: "项目工作台",
      confirmer: "用户触发",
      command: cmd,
      result: res.success ? "APPROVED_OK" : "APPROVED_FAIL",
    });
    setIsBuilding(false);
  };

  const handleConfirmFlash = async () => {
    setGateModalOpen(false);
    setBottomTab("build");
    const cmd = activeProject.profile.flashCmd || "echo 未配置烧录命令";
    const res = await nativeRunCommand(activeProject.path, cmd);
    const combined = [res.stdout, res.stderr].filter(Boolean).join("\n");
    setBuildOutput(`${combined}\n烧录命令已执行，可切换「串口监视器」观察实时输出。`);
    setRecentBuildOutput(combined);
    addAuditLog({
      action: `烧录固件至 ${activeProject.profile.chip}`,
      riskLevel: "HIGH",
      proposer: "项目工作台",
      confirmer: "用户确认闸门",
      command: cmd,
      result: res.success ? "APPROVED_OK" : "APPROVED_FAIL",
    });
  };

  const handleRejectFlash = () => {
    setGateModalOpen(false);
    addAuditLog({
      action: `烧录固件至 ${activeProject.profile.chip}`,
      riskLevel: "HIGH",
      proposer: "项目工作台",
      confirmer: "用户拒绝",
      command: activeProject.profile.flashCmd || "flash",
      result: "REJECTED",
    });
  };

  // 对标 DeepTutor：日志判定 FAIL 自动沉淀结构化 Bug 入图谱并驱动每日计划
  const handleRunJudge = () => {
    setBottomTab("judge");
    const { evidence, suggestedKnowledgeIds } = judgeSerialLog(serialLogBuffer, expectation);
    setLastJudgeEvidence(evidence);

    if (evidence.verdict === "FAIL") {
      addBug({
        projectId: activeProject.id,
        title: `${evidence.signature ?? "运行时异常"} · ${evidence.fileLine ?? activeProject.profile.chip}`,
        symptom: evidence.summary,
        logEvidence: evidence.rawExcerpt,
        rootCause: evidence.registers?.BFAR
          ? `寄存器解码命中 ${evidence.registers.CFSR_BITS ?? "HardFault"}，BFAR=${evidence.registers.BFAR}`
          : "串口日志触发崩溃签名，已自动沉淀至 Bug 图谱并生成补强计划",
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
      milestoneId: `ms-${activeProject.id}-1`,
      title: newTaskTitle.trim(),
      acceptanceCriteria: newTaskAccept.trim() || "串口输出期望标志且无崩溃签名",
      source: "manual",
      status: "todo",
    });
    setNewTaskTitle("");
    setNewTaskAccept("");
  };

  const doneTasksCount = projectTasks.filter((t) => t.status === "done").length;
  const resolvedBugsCount = projectBugs.filter((b) => b.status === "resolved").length;

  return (
    <div className="mx-auto max-w-[1160px] space-y-5">
      {/* 顶部 IDE 工具栏（编译 / 烧录进工具栏，全页唯一橙色主按钮：机器判卷） */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title m-0">项目工作台</h1>
          <select
            value={activeProject.id}
            onChange={(e) => setActiveProject(e.target.value)}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-[14px] font-medium"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <span className="font-mono-data text-[13px] text-[var(--text-secondary)]">
            {activeProject.profile.chip.split(" ")[0]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode(viewMode === "ide" ? "tasks" : "ide")}
            className="btn-ghost"
          >
            {viewMode === "ide" ? "任务与复盘" : "返回代码 IDE"}
          </button>
          <button onClick={handleBuild} disabled={isBuilding} className="btn-secondary">
            <Play className="h-4 w-4" />
            <span>{isBuilding ? "编译中..." : "编译"}</span>
          </button>
          <button onClick={() => setGateModalOpen(true)} className="btn-secondary">
            <Upload className="h-4 w-4" />
            <span>烧录</span>
          </button>
          <button onClick={handleRunJudge} className="btn-primary">
            <Terminal className="h-4 w-4" />
            <span>机器判卷</span>
          </button>
          <button
            onClick={() => deleteProject(activeProject.id)}
            title="删除当前项目"
            className="btn-ghost !p-2"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 主视图 1：真 IDE 工作台（文件树 + Monaco 多标签 + 底部串口/构建/判卷） */}
      {viewMode === "ide" ? (
        <div className="space-y-5">
          <CodeWorkspace
            projectPath={activeProject.path}
            projectChip={activeProject.profile.chip}
            jumpTarget={jumpTarget}
          />
          <BottomTerminalPanel
            project={activeProject}
            activeTab={bottomTab}
            onTabChange={setBottomTab}
            buildOutput={buildOutput}
            expectation={expectation}
            onExpectationChange={setExpectation}
            onRunJudge={handleRunJudge}
            autoSedimentNotice={autoSedimentNotice}
            onJumpToFileLine={handleJumpToFileLine}
          />
        </div>
      ) : (
        /* 主视图 2：任务拆解与复盘统计 */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="blueprint-card space-y-5 p-5 lg:col-span-8">
            <div>
              <h2 className="section-title m-0">任务拆解与验收标准</h2>
              <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                {activeProject.goal}
              </p>
            </div>
            <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-default)]">
              {projectTasks.map((t) => (
                <div
                  key={t.id}
                  onClick={() => toggleTaskStatus(t.id)}
                  className="flex cursor-pointer items-start justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="text-[15px] font-medium">{t.title}</div>
                    <div className="mt-1 font-mono-data text-[13px] text-[var(--text-secondary)]">
                      验收：{t.acceptanceCriteria}
                    </div>
                  </div>
                  <span
                    className="shrink-0 font-mono-data text-[13px]"
                    style={{
                      color: t.status === "done" ? "var(--status-pass)" : "var(--accent)",
                    }}
                  >
                    {t.status === "done" ? "已完成" : "进行中"}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5 border-t border-[var(--border-default)] pt-4">
              <input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="新增子任务..."
                className="min-w-[200px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
              <input
                value={newTaskAccept}
                onChange={(e) => setNewTaskAccept(e.target.value)}
                placeholder="验收标志"
                className="font-mono-data w-48 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
              />
              <button onClick={handleAddTask} className="btn-secondary">
                <Plus className="h-4 w-4" />
                <span>添加</span>
              </button>
            </div>
          </section>

          <aside className="blueprint-card space-y-4 p-5 lg:col-span-4">
            <h2 className="section-title m-0">项目复盘统计</h2>
            <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
              <div className="flex justify-between py-3">
                <span className="text-[var(--text-secondary)]">工程路径</span>
                <span className="font-mono-data max-w-[160px] truncate text-[13px]">
                  {activeProject.path}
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
            <button onClick={() => setActivePage("bug-graph")} className="btn-secondary w-full">
              前往 Bug 图谱查看沉淀
            </button>
          </aside>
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
            <p className="mt-3 text-[14px] text-[var(--text-secondary)]">
              请确认板卡供电、接线与安全状态，执行结果将写入审计日志：
            </p>
            <div className="mt-3 bg-[var(--bg-code)] p-3 font-mono-data text-[13px] break-all">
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
