import {
  ArrowRight,
  BookOpen,
  CheckSquare,
  FolderKanban,
  FolderOpen,
  Plus,
  RefreshCw,
  Square,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";

export function DashboardPage() {
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const milestones = useAppStore((s) => s.milestones);
  const dailyPlan = useAppStore((s) => s.dailyPlan);
  const planMaxMinutes = useAppStore((s) => s.planMaxMinutes);
  const setPlanMaxMinutes = useAppStore((s) => s.setPlanMaxMinutes);
  const toggleDailyPlanItem = useAppStore((s) => s.toggleDailyPlanItem);
  const regenerateDailyPlan = useAppStore((s) => s.regenerateDailyPlan);
  const bugs = useAppStore((s) => s.bugs);
  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const openProjectWizard = useAppStore((s) => s.openProjectWizard);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  // 干净出厂态：欢迎态驾驶舱（一句产品定位 + 三个入口卡片）
  if (!activeProject) {
    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-5">
          <h1 className="page-title m-0">欢迎使用嵌入式项目陪跑导师</h1>
          <p className="mt-2 text-[15px] text-[var(--text-secondary)]">
            陪你把真实硬件项目做完，把每一次报错沉淀为自己的工程能力。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* 入口 1：导入已有工程（全页唯一橙色主按钮） */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-3">
              <FolderOpen className="h-6 w-6 text-[var(--accent)]" />
              <h2 className="section-title m-0">导入已有工程</h2>
              <p className="text-[14px] text-[var(--text-secondary)]">
                选择本地工程目录，自动识别 Keil / CubeIDE / CMake / PlatformIO / ESP-IDF / Arduino / ROS 2，立即在内置编辑器中打开。
              </p>
            </div>
            <button
              onClick={() => openProjectWizard("folder")}
              className="btn-primary mt-6 w-full"
            >
              <span>选择工程文件夹</span>
            </button>
          </section>

          {/* 入口 2：新建项目 */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-3">
              <Plus className="h-6 w-6 text-[var(--text-primary)]" />
              <h2 className="section-title m-0">新建项目</h2>
              <p className="text-[14px] text-[var(--text-secondary)]">
                手动填写项目名称、目标芯片与研发目标，系统将为你生成里程碑、任务拆解与专属排障记录。
              </p>
            </div>
            <button
              onClick={() => openProjectWizard("manual")}
              className="btn-secondary mt-6 w-full"
            >
              <span>手动创建项目</span>
            </button>
          </section>

          {/* 入口 3：先逛逛 */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-3">
              <BookOpen className="h-6 w-6 text-[var(--text-primary)]" />
              <h2 className="section-title m-0">先逛逛</h2>
              <p className="text-[14px] text-[var(--text-secondary)]">
                先浏览内置的离线嵌入式知识库、完成一次能力摸底测评，或配置你的大模型供应商。
              </p>
            </div>
            <button
              onClick={() => setActivePage("knowledge")}
              className="btn-secondary mt-6 w-full"
            >
              <span>浏览知识库与各页面</span>
            </button>
          </section>
        </div>
      </div>
    );
  }

  const projectMilestones = milestones.filter((m) => m.projectId === activeProject.id);
  const projectBugs = bugs.filter((b) => b.projectId === activeProject.id);
  const doneMilestones = projectMilestones.filter((m) => m.status === "done").length;
  const milestonePct =
    projectMilestones.length > 0
      ? Math.round((doneMilestones / projectMilestones.length) * 100)
      : 0;
  const completedPlanCount = dailyPlan.items.filter((i) => i.completed).length;

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">驾驶舱</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            {activeProject.name}
          </p>
        </div>
        <button onClick={() => setActivePage("workbench")} className="btn-primary">
          <FolderKanban className="h-4 w-4" />
          <span>进入项目工作台</span>
        </button>
      </div>

      {/* 严格四个区块：今日计划（主视觉） + 右侧里程碑 / 最近 Bug / 硬件状态 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="blueprint-card p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-4">
            <div className="flex items-baseline gap-3">
              <h2 className="section-title m-0">今日计划</h2>
              <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
                {completedPlanCount}/{dailyPlan.items.length} · {dailyPlan.totalMinutes}/{planMaxMinutes} 分钟
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={planMaxMinutes}
                onChange={(e) => setPlanMaxMinutes(Number(e.target.value))}
                title="每日计划总时长上限"
                className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[13px]"
              >
                {[30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    上限 {m}m
                  </option>
                ))}
              </select>
              <button onClick={regenerateDailyPlan} className="btn-ghost">
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重算</span>
              </button>
            </div>
          </div>

          {dailyPlan.items.length === 0 ? (
            <div className="py-10 text-[14px] text-[var(--text-secondary)]">
              <p>积累中：在工作台拆解任务或跑一次日志判定后，每日计划将自动生成在这里。</p>
              <button
                onClick={() => setActivePage("workbench")}
                className="btn-secondary mt-4"
              >
                前往工作台
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {dailyPlan.items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => toggleDailyPlanItem(item.id)}
                  className={`flex cursor-pointer items-start gap-3.5 py-4 transition-opacity ${
                    item.completed ? "opacity-55" : "hover:opacity-90"
                  }`}
                >
                  {item.completed ? (
                    <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-pass)]" />
                  ) : (
                    <Square className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-[13px] font-medium"
                        style={{
                          color:
                            item.type === "reinforce" || item.type === "fsrs_due"
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                        }}
                      >
                        [
                        {item.type === "reinforce"
                          ? "高置信盲区"
                          : item.type === "fsrs_due"
                          ? "FSRS 到期"
                          : "里程碑"}
                        ]
                      </span>
                      <span
                        className={`text-[15px] font-medium ${
                          item.completed ? "line-through text-[var(--text-muted)]" : ""
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
                        {item.estimatedMinutes}m
                        {item.retrievability !== undefined ? ` · R=${item.retrievability}%` : ""}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                      依据：{item.reason}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6 lg:col-span-5">
          <section className="blueprint-card p-5">
            <div className="flex items-baseline justify-between border-b border-[var(--border-default)] pb-3">
              <h2 className="section-title m-0">里程碑进度</h2>
              <span className="font-mono-data text-[15px] font-semibold text-[var(--accent)]">
                {milestonePct}%
              </span>
            </div>
            <div className="mt-4 h-2 w-full bg-[var(--bg-subtle)]">
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{ width: `${milestonePct}%` }}
              />
            </div>
            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {projectMilestones.map((ms) => (
                <div
                  key={ms.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-[14px]"
                >
                  <span
                    className={
                      ms.status === "done"
                        ? "text-[var(--text-muted)] line-through"
                        : "text-[var(--text-primary)]"
                    }
                  >
                    {ms.title}
                  </span>
                  <span
                    className="shrink-0 font-mono-data text-[13px]"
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
                </div>
              ))}
            </div>
          </section>

          <section className="blueprint-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <h2 className="section-title m-0">最近 Bug</h2>
              <button onClick={() => setActivePage("bug-graph")} className="btn-ghost !px-1">
                <span>图谱</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {projectBugs.length === 0 ? (
              <div className="py-5 text-[14px] text-[var(--text-secondary)]">
                积累中：在工作台跑一次日志判定，报错将自动沉淀到这里。
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {projectBugs.slice(0, 3).map((bug) => (
                  <div
                    key={bug.id}
                    onClick={() => setActivePage("bug-graph")}
                    className="cursor-pointer py-3 hover:opacity-85"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-medium">{bug.title}</span>
                      <span
                        className="shrink-0 font-mono-data text-[13px]"
                        style={{
                          color:
                            bug.status === "resolved"
                              ? "var(--status-pass)"
                              : "var(--status-fail)",
                        }}
                      >
                        ×{bug.recurrenceCount}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[13px] text-[var(--text-secondary)]">
                      {bug.rootCause}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="blueprint-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <h2 className="section-title m-0">硬件状态</h2>
              <span
                className="font-mono-data text-[13px]"
                style={{
                  color: hardwareStatus.serialConnected
                    ? "var(--status-pass)"
                    : "var(--text-muted)",
                }}
              >
                {hardwareStatus.serialConnected ? "已连接" : "未连接"}
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[var(--text-secondary)]">串口通道</span>
                <span className="font-mono-data text-[13px]">
                  {activeProject.profile.serialPort || hardwareStatus.serialPort} ·{" "}
                  {activeProject.profile.baudRate || hardwareStatus.baudRate}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[var(--text-secondary)]">目标芯片</span>
                <span className="font-mono-data text-[13px]">
                  {activeProject.profile.chip.split(" ")[0]}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
