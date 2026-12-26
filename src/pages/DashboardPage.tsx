import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  CheckSquare,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { BUILTIN_EXAM_QUESTIONS } from "@/data/examBank";
import { buildTomorrowPlanPreview } from "@/lib/projectFactory";
import { useAppStore } from "@/store/useAppStore";
import type { DailyPlan, DailyPlanItem } from "@/types/models";

function planTypeLabel(type: DailyPlanItem["type"]): string {
  switch (type) {
    case "custom":
      return "自定义";
    case "reinforce":
      return "高置信盲区";
    case "exam_due":
      return "到期复习题";
    case "exam_weak":
      return "薄弱新题";
    case "fsrs_due":
      return "FSRS 到期";
    case "project":
      return "里程碑";
  }
}

export function DashboardPage() {
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const milestones = useAppStore((s) => s.milestones);
  const tasks = useAppStore((s) => s.tasks);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const customQuestions = useAppStore((s) => s.customQuestions);
  const examAttempts = useAppStore((s) => s.examAttempts);
  const wrongQuestions = useAppStore((s) => s.wrongQuestions);
  const dailyPlan = useAppStore((s) => s.dailyPlan);
  const planMaxMinutes = useAppStore((s) => s.planMaxMinutes);
  const setPlanMaxMinutes = useAppStore((s) => s.setPlanMaxMinutes);
  const toggleDailyPlanItem = useAppStore((s) => s.toggleDailyPlanItem);
  const addCustomPlanItem = useAppStore((s) => s.addCustomPlanItem);
  const updateDailyPlanItem = useAppStore((s) => s.updateDailyPlanItem);
  const deleteDailyPlanItem = useAppStore((s) => s.deleteDailyPlanItem);
  const togglePinDailyPlanItem = useAppStore((s) => s.togglePinDailyPlanItem);
  const regenerateDailyPlan = useAppStore((s) => s.regenerateDailyPlan);
  const bugs = useAppStore((s) => s.bugs);
  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const openProjectWizard = useAppStore((s) => s.openProjectWizard);
  const openExamWithFocus = useAppStore((s) => s.openExamWithFocus);

  const [planDayView, setPlanDayView] = useState<"today" | "tomorrow">("today");
  const [showAddPlan, setShowAddPlan] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanMinutes, setNewPlanMinutes] = useState("25");
  const [newPlanPinned, setNewPlanPinned] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editPlanTitle, setEditPlanTitle] = useState("");
  const [editPlanMinutes, setEditPlanMinutes] = useState("20");

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const allQuestions = useMemo(
    () => [...customQuestions, ...BUILTIN_EXAM_QUESTIONS],
    [customQuestions]
  );

  const tomorrowPlan: DailyPlan = useMemo(
    () =>
      buildTomorrowPlanPreview(
        projects,
        activeProjectId,
        tasks,
        knowledgeNodes,
        planMaxMinutes,
        {
          allQuestions,
          attempts: examAttempts,
          wrongQuestions,
        }
      ),
    [
      projects,
      activeProjectId,
      tasks,
      knowledgeNodes,
      planMaxMinutes,
      allQuestions,
      examAttempts,
      wrongQuestions,
    ]
  );

  const activePlan = planDayView === "today" ? dailyPlan : tomorrowPlan;
  const completedPlanCount = activePlan.items.filter((i) => i.completed).length;

  const renderPlanPanel = () => (
    <section className="blueprint-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="section-title m-0">
            {planDayView === "today" ? "今日计划" : "次日计划预览（FSRS 到期推演）"}
          </h2>
          <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
            {planDayView === "today" ? `${completedPlanCount}/` : ""}
            {activePlan.items.length} 项 · {activePlan.totalMinutes}/{planMaxMinutes} 分钟
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5 text-[12.5px]">
            <button
              onClick={() => setPlanDayView("today")}
              className={`cursor-pointer rounded-[var(--radius-xs)] px-2.5 py-0.5 ${
                planDayView === "today"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              今日
            </button>
            <button
              onClick={() => setPlanDayView("tomorrow")}
              className={`cursor-pointer rounded-[var(--radius-xs)] px-2.5 py-0.5 ${
                planDayView === "tomorrow"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              次日预览
            </button>
          </div>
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
          {planDayView === "today" && (
            <button
              onClick={() => setShowAddPlan((v) => !v)}
              className="btn-secondary !py-1 text-[12.5px]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加计划</span>
            </button>
          )}
          <button onClick={regenerateDailyPlan} className="btn-ghost" title="重新计算自动推荐项（手动自定义条目会被保留）">
            <RefreshCw className="h-3.5 w-3.5" />
            <span>重算</span>
          </button>
        </div>
      </div>

      {planDayView === "today" && showAddPlan && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
          <input
            value={newPlanTitle}
            onChange={(e) => setNewPlanTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newPlanTitle.trim()) {
                addCustomPlanItem({
                  title: newPlanTitle,
                  estimatedMinutes: Number(newPlanMinutes) || 20,
                  pinned: newPlanPinned,
                });
                setNewPlanTitle("");
                setNewPlanMinutes("25");
                setNewPlanPinned(false);
                setShowAddPlan(false);
              }
            }}
            placeholder="输入自定义今日计划（重算时不会被冲掉）..."
            className="min-w-[200px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-[13.5px]"
          />
          <input
            type="number"
            min={5}
            max={240}
            value={newPlanMinutes}
            onChange={(e) => setNewPlanMinutes(e.target.value)}
            className="font-mono-data w-20 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1.5 text-[13px]"
            title="预计时长（分钟）"
          />
          <span className="text-[12.5px] text-[var(--text-muted)]">分钟</span>
          <label className="flex cursor-pointer items-center gap-1 text-[12.5px] text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={newPlanPinned}
              onChange={(e) => setNewPlanPinned(e.target.checked)}
            />
            <span>置顶</span>
          </label>
          <button
            disabled={!newPlanTitle.trim()}
            onClick={() => {
              addCustomPlanItem({
                title: newPlanTitle,
                estimatedMinutes: Number(newPlanMinutes) || 20,
                pinned: newPlanPinned,
              });
              setNewPlanTitle("");
              setNewPlanMinutes("25");
              setNewPlanPinned(false);
              setShowAddPlan(false);
            }}
            className="btn-primary !py-1 text-[12.5px]"
          >
            添加
          </button>
        </div>
      )}

      {activePlan.items.length === 0 ? (
        <div className="py-10 text-[14px] text-[var(--text-secondary)]">
          <p className="m-0">
            积累中：开始一轮嵌入刷题，或在「项目陪跑」拆解任务/跑一次日志判定后，FSRS 到期复习题与薄弱知识点计划会自动出现在这里。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => openExamWithFocus({ tab: "daily" })}
              className="btn-secondary"
            >
              <GraduationCap className="h-4 w-4" />
              <span>开始今日刷题</span>
            </button>
            {activeProject && (
              <button onClick={() => setActivePage("workbench")} className="btn-ghost">
                前往项目陪跑
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)]">
          {activePlan.items.map((item) => {
            const isExamItem =
              item.type === "exam_due" ||
              item.type === "exam_weak" ||
              Boolean(item.linkedQuestionIds?.length);
            return (
              <div
                key={item.id}
                className={`flex items-start gap-3.5 py-4 transition-opacity ${
                  item.completed && planDayView === "today" ? "opacity-55" : ""
                }`}
              >
                {planDayView === "today" ? (
                  <button
                    type="button"
                    onClick={() => toggleDailyPlanItem(item.id)}
                    className="mt-0.5 cursor-pointer border-none bg-transparent p-0"
                    title="标记完成"
                  >
                    {item.completed ? (
                      <CheckSquare className="h-5 w-5 shrink-0 text-[var(--status-pass)]" />
                    ) : (
                      <Square className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                    )}
                  </button>
                ) : (
                  <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                )}

                <div className="min-w-0 flex-1">
                  {editingPlanId === item.id && planDayView === "today" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={editPlanTitle}
                        onChange={(e) => setEditPlanTitle(e.target.value)}
                        className="min-w-[180px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13.5px]"
                      />
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={editPlanMinutes}
                        onChange={(e) => setEditPlanMinutes(e.target.value)}
                        className="font-mono-data w-20 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[13px]"
                      />
                      <span className="text-[12px] text-[var(--text-muted)]">m</span>
                      <button
                        onClick={() => {
                          updateDailyPlanItem(item.id, {
                            title: editPlanTitle,
                            estimatedMinutes: Number(editPlanMinutes) || item.estimatedMinutes,
                          });
                          setEditingPlanId(null);
                        }}
                        className="btn-primary !px-2 !py-1 text-[12px]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>保存</span>
                      </button>
                      <button
                        onClick={() => setEditingPlanId(null)}
                        className="btn-ghost !p-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.pinned && (
                          <span className="rounded-[var(--radius-xs)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--accent)]">
                            置顶
                          </span>
                        )}
                        <span
                          className="text-[13px] font-medium"
                          style={{
                            color:
                              item.type === "project"
                                ? "var(--text-secondary)"
                                : item.type === "custom"
                                ? "var(--status-pass)"
                                : "var(--accent)",
                          }}
                        >
                          [{planTypeLabel(item.type)}]
                        </span>
                        <span
                          className={`text-[15px] font-medium ${
                            item.completed && planDayView === "today"
                              ? "line-through text-[var(--text-muted)]"
                              : ""
                          }`}
                        >
                          {item.title}
                        </span>
                        {item.isTemplate && (
                          <span className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                            模板建议
                          </span>
                        )}
                        <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
                          {item.estimatedMinutes}m
                          {item.retrievability !== undefined ? ` · 保持率 ${item.retrievability}%` : ""}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {isExamItem && (
                          <button
                            onClick={() =>
                              openExamWithFocus({
                                tab: "daily",
                                questionIds: item.linkedQuestionIds ?? null,
                              })
                            }
                            className="btn-secondary !py-1 text-[12.5px]"
                          >
                            <span>去刷题</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {planDayView === "today" && (
                          <>
                            <button
                              onClick={() => togglePinDailyPlanItem(item.id)}
                              title={item.pinned ? "取消置顶" : "置顶此计划"}
                              className={`btn-ghost !p-1 ${
                                item.pinned ? "!text-[var(--accent)]" : ""
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setEditingPlanId(item.id);
                                setEditPlanTitle(item.title);
                                setEditPlanMinutes(String(item.estimatedMinutes));
                              }}
                              title="编辑标题与时长"
                              className="btn-ghost !p-1"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => deleteDailyPlanItem(item.id)}
                              title="删除此计划条目"
                              className="btn-ghost !p-1 hover:!text-[var(--status-fail)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <p className="mt-1.5 mb-0 text-[13px] text-[var(--text-secondary)]">
                    来历：{item.reason}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  // 干净出厂态：无项目时的欢迎态今日驾驶（支持全新用户无项目直接刷题，刷题后即刻展示学习计划与次日复习推演）
  if (!activeProject) {
    const hasExamProgress =
      knowledgeNodes.length > 0 || examAttempts.length > 0 || dailyPlan.items.length > 0;

    return (
      <div className="mx-auto max-w-[1040px] space-y-6">
        <div className="border-b border-[var(--border-default)] pb-5">
          <h1 className="page-title m-0">欢迎使用嵌入式项目陪跑导师</h1>
          <p className="mt-2 text-[15px] text-[var(--text-secondary)]">
            嵌入式助手 = 项目陪跑 + 能力攻坚 + 嵌入刷题。即使暂未建工程，也可直接刷题生成能力画像与 FSRS 记忆计划。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {/* 入口 1：导入已有工程（全页唯一主色按钮） */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-2.5">
              <FolderOpen className="h-6 w-6 text-[var(--accent)]" />
              <h2 className="section-title m-0">导入已有工程</h2>
              <p className="text-[13.5px] text-[var(--text-secondary)]">
                自动识别 Keil / CubeIDE / CMake / PlatformIO / ESP-IDF / ROS 2，联动源码攻坚与串口判卷。
              </p>
            </div>
            <button
              onClick={() => openProjectWizard("folder")}
              className="btn-primary mt-5 w-full"
            >
              <span>选择工程文件夹</span>
            </button>
          </section>

          {/* 入口 2：直接嵌入刷题 */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-2.5">
              <GraduationCap className="h-6 w-6 text-[var(--accent)]" />
              <h2 className="section-title m-0">嵌入刷题</h2>
              <p className="text-[13.5px] text-[var(--text-secondary)]">
                内置 {BUILTIN_EXAM_QUESTIONS.length} 道嵌入式核心知识题，无项目也能直接每日一练或模拟测验，自动建 FSRS 卡与能力画像。
              </p>
            </div>
            <button
              onClick={() => openExamWithFocus({ tab: "daily" })}
              className="btn-secondary mt-5 w-full"
            >
              <span>进入嵌入刷题</span>
            </button>
          </section>

          {/* 入口 3：新建项目 */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-2.5">
              <Plus className="h-6 w-6 text-[var(--text-primary)]" />
              <h2 className="section-title m-0">新建硬件项目</h2>
              <p className="text-[13.5px] text-[var(--text-secondary)]">
                填写目标芯片与研发目标，自动生成里程碑拆解、任务列表与专属排障记录。
              </p>
            </div>
            <button
              onClick={() => openProjectWizard("manual")}
              className="btn-secondary mt-5 w-full"
            >
              <span>手动创建项目</span>
            </button>
          </section>

          {/* 入口 4：知识文库 */}
          <section className="blueprint-card flex flex-col justify-between p-5">
            <div className="space-y-2.5">
              <BookOpen className="h-6 w-6 text-[var(--text-primary)]" />
              <h2 className="section-title m-0">知识文库</h2>
              <p className="text-[13.5px] text-[var(--text-secondary)]">
                检索 ESP-IDF / FreeRTOS / RT-Thread / Zephyr / ROS 2 开源原文，条目底部直连同知识点刷题。
              </p>
            </div>
            <button
              onClick={() => setActivePage("knowledge")}
              className="btn-secondary mt-5 w-full"
            >
              <span>浏览知识文库</span>
            </button>
          </section>
        </div>

        {/* 全新用户无项目直接刷题后，立刻在今日驾驶看到今日计划 + 次日到期复习题预览 + 能力攻坚/错题图谱直达 */}
        {hasExamProgress && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">{renderPlanPanel()}</div>
            <section className="blueprint-card flex flex-col justify-between p-5 lg:col-span-4">
              <div className="space-y-3">
                <h2 className="section-title m-0 border-b border-[var(--border-default)] pb-3">
                  刷题与 FSRS 成长进度
                </h2>
                <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[var(--text-secondary)]">已建 FSRS 知识卡</span>
                    <span className="font-mono-data font-semibold text-[var(--accent)]">
                      {knowledgeNodes.length} 张
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[var(--text-secondary)]">累计刷题作答</span>
                    <span className="font-mono-data">{examAttempts.length} 次</span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[var(--text-secondary)]">待攻克错题</span>
                    <span className="font-mono-data text-[var(--status-fail)]">
                      {wrongQuestions.filter((w) => w.status === "open").length} 题
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[var(--text-secondary)]">次日到期复习项</span>
                    <span className="font-mono-data text-[var(--accent)]">
                      {tomorrowPlan.items.filter((i) => i.type === "exam_due" || i.type === "fsrs_due").length} 项
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <button
                  onClick={() => setActivePage("capability")}
                  className="btn-secondary w-full"
                >
                  打开能力攻坚
                </button>
                <button
                  onClick={() => setActivePage("bug-graph")}
                  className="btn-ghost w-full"
                >
                  打开错题图谱
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  const projectMilestones = milestones.filter((m) => m.projectId === activeProject.id);
  const projectBugs = bugs.filter((b) => b.projectId === activeProject.id);
  const openWrongCount = wrongQuestions.filter((w) => w.status === "open").length;
  const doneMilestones = projectMilestones.filter((m) => m.status === "done").length;
  const milestonePct =
    projectMilestones.length > 0
      ? Math.round((doneMilestones / projectMilestones.length) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">今日驾驶</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            {activeProject.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => openExamWithFocus({ tab: "daily" })}
            className="btn-secondary"
          >
            <GraduationCap className="h-4 w-4" />
            <span>每日一练</span>
          </button>
          <button onClick={() => setActivePage("workbench")} className="btn-primary">
            <FolderKanban className="h-4 w-4" />
            <span>进入项目陪跑</span>
          </button>
        </div>
      </div>

      {/* 严格四个区块：今日/次日计划（主视觉） + 右侧里程碑 / 最近 Bug 与错题 / 硬件状态 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">{renderPlanPanel()}</div>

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
            {projectMilestones.length === 0 ? (
              <div className="py-5 text-[13.5px] text-[var(--text-secondary)]">
                暂未设置里程碑（已跳过模板生成或已清空）。可在「项目陪跑 → 任务与复盘」手动添加你的里程碑与任务。
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                {projectMilestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-[14px]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={
                          ms.status === "done"
                            ? "truncate text-[var(--text-muted)] line-through"
                            : "truncate text-[var(--text-primary)]"
                        }
                      >
                        {ms.title}
                      </span>
                      {ms.isTemplate && (
                        <span className="shrink-0 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          模板建议
                        </span>
                      )}
                    </div>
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
            )}
          </section>

          <section className="blueprint-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <h2 className="section-title m-0">
                最近 Bug 与错题{openWrongCount > 0 ? ` (${openWrongCount})` : ""}
              </h2>
              <button onClick={() => setActivePage("bug-graph")} className="btn-ghost !px-1">
                <span>图谱</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {projectBugs.length === 0 && openWrongCount === 0 ? (
              <div className="py-5 text-[14px] text-[var(--text-secondary)]">
                积累中：在「项目陪跑」跑一次日志判定或刷题答错，报错与错题将自动沉淀到错题图谱。
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {projectBugs.slice(0, 2).map((bug) => (
                  <div
                    key={bug.id}
                    onClick={() => setActivePage("bug-graph")}
                    className="cursor-pointer py-3 hover:opacity-85"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-medium">[Bug] {bug.title}</span>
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
                    <p className="mt-1 mb-0 truncate text-[13px] text-[var(--text-secondary)]">
                      {bug.rootCause}
                    </p>
                  </div>
                ))}
                {wrongQuestions
                  .filter((w) => w.status === "open")
                  .slice(0, 2)
                  .map((w) => (
                    <div
                      key={w.id}
                      onClick={() => setActivePage("bug-graph")}
                      className="cursor-pointer py-3 hover:opacity-85"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-medium">
                          [{w.highConfidenceMistake ? "盲区错题" : "错题"}] {w.knowledgeTag}
                        </span>
                        <span className="shrink-0 font-mono-data text-[13px] text-[var(--status-fail)]">
                          ×{w.recurrenceCount}
                        </span>
                      </div>
                      <p className="mt-1 mb-0 truncate text-[13px] text-[var(--text-secondary)]">
                        {w.wrongReason}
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
                  {activeProject.profile.serialPort || hardwareStatus.serialPort || "待选择串口"} ·{" "}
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
