import assert from "node:assert/strict";
import { createServer } from "vite";

const memStorage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
    setItem: (k, v) => memStorage.set(k, String(v)),
    removeItem: (k) => memStorage.delete(k),
  },
};
globalThis.localStorage = globalThis.window.localStorage;

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { useAppStore, APP_KB_VERSION } = await server.ssrLoadModule("/src/store/useAppStore.ts");

  assert.ok(
    APP_KB_VERSION.localeCompare("2.4.6", undefined, { numeric: true }) >= 0,
    `应用版本口径必须 >= 2.4.6，当前为 ${APP_KB_VERSION}`
  );

  // 1. 新建模板项目
  const projId = "proj-v246-plan-sync";
  useAppStore.getState().createUserProject({
    id: projId,
    name: "STM32 传感器采集与串口验证",
    goal: "验证今日驾驶勾选项目任务条目同步推进与回退里程碑",
    path: "",
    projectType: "cmake",
    createdAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
    currentStep: "intake",
    profile: {
      chip: "STM32F407VET6",
      buildCmd: "cmake --build build",
      flashCmd: "openocd",
      serialPort: "",
      baudRate: 115200,
      peripherals: ["USART1", "I2C1"],
      structureSummary: "模板测试工程",
      detectedFiles: [],
    },
  });

  const getMilestoneProgress = (projectId) => {
    const ms = useAppStore
      .getState()
      .milestones.filter((m) => m.projectId === projectId)
      .sort((a, b) => a.order - b.order);
    const done = ms.filter((m) => m.status === "done").length;
    const pct = ms.length > 0 ? Math.round((done / ms.length) * 100) : 0;
    return { ms, done, pct };
  };

  let st = useAppStore.getState();
  const initialProgress = getMilestoneProgress(projId);
  assert.equal(initialProgress.ms.length, 3, "模板项目应包含 3 个里程碑");
  assert.equal(initialProgress.pct, 0, "初始里程碑进度应为 0%");
  assert.equal(initialProgress.ms[0].status, "in_progress", "初始 M1 应为 in_progress");
  assert.equal(initialProgress.ms[1].status, "todo", "初始 M2 应为 todo");

  const m1Id = initialProgress.ms[0].id;
  const m1Tasks = st.tasks.filter((t) => t.projectId === projId && t.milestoneId === m1Id);
  assert.ok(m1Tasks.length >= 1, "M1 必须有至少 1 个模板任务");

  // 2. 在今日驾驶勾选 M1 对应的每日计划条目（dp-task-<taskId>）
  for (const t of m1Tasks) {
    const planItemId = `dp-task-${t.id}`;
    const planItem = useAppStore.getState().dailyPlan.items.find((i) => i.id === planItemId);
    assert.ok(planItem, `今日计划必须包含项目任务条目 ${planItemId}`);
    assert.equal(planItem.completed, false, "勾选前计划条目应为未完成");
    useAppStore.getState().toggleDailyPlanItem(planItemId);
  }

  st = useAppStore.getState();
  for (const t of m1Tasks) {
    const updatedTask = st.tasks.find((x) => x.id === t.id);
    assert.equal(updatedTask?.status, "done", "勾选每日计划项目任务条目后底层 ProjectTask 必须置为 done");
    const updatedPlanItem = st.dailyPlan.items.find((i) => i.id === `dp-task-${t.id}`);
    assert.equal(updatedPlanItem?.completed, true, "每日计划条目本身应保持在列表内且为已完成状态");
  }

  const checkedProgress = getMilestoneProgress(projId);
  assert.equal(checkedProgress.ms[0].status, "done", "勾完 M1 计划条目后 M1 必须变为 done");
  assert.equal(checkedProgress.ms[1].status, "in_progress", "勾完 M1 计划条目后 M2 必须变为 in_progress");
  assert.equal(checkedProgress.pct, 33, `勾完 M1 计划条目后里程碑进度必须立即为 33%，实际为 ${checkedProgress.pct}%`);

  // 3. 在今日驾驶取消勾选 M1 计划条目 -> 任务回退 in_progress，里程碑进度回 0%，M2 回退 todo
  for (const t of m1Tasks) {
    useAppStore.getState().toggleDailyPlanItem(`dp-task-${t.id}`);
  }

  st = useAppStore.getState();
  for (const t of m1Tasks) {
    const revertedTask = st.tasks.find((x) => x.id === t.id);
    assert.equal(revertedTask?.status, "in_progress", "取消勾选后底层 ProjectTask 必须回退为 in_progress");
    const revertedPlanItem = st.dailyPlan.items.find((i) => i.id === `dp-task-${t.id}`);
    assert.equal(revertedPlanItem?.completed, false, "取消勾选后每日计划条目应恢复为未完成");
  }

  const revertedProgress = getMilestoneProgress(projId);
  assert.equal(revertedProgress.ms[0].status, "in_progress", "取消勾选后 M1 必须回退为 in_progress");
  assert.equal(revertedProgress.ms[1].status, "todo", "取消勾选后 M2 必须同步回退为 todo");
  assert.equal(revertedProgress.pct, 0, `取消勾选后里程碑进度必须回 0%，实际为 ${revertedProgress.pct}%`);

  // 4. 非项目任务条目（自定义计划）勾选不得影响项目任务或里程碑
  const customItem = useAppStore.getState().addCustomPlanItem({
    title: "阅读 STM32 参考手册时钟树章节",
    estimatedMinutes: 15,
  });
  assert.ok(customItem, "应可正常添加自定义计划条目");
  useAppStore.getState().toggleDailyPlanItem(customItem.id);
  const afterCustom = getMilestoneProgress(projId);
  assert.equal(afterCustom.pct, 0, "勾选非项目任务条目不得误推里程碑");

  console.log("[PASS v2.4.6] 今日驾驶勾选 dp-task-<taskId> 同步 ProjectTask & 里程碑推进 33% / 取消勾选回退 0% 全部通过");
} finally {
  await server.close();
}
