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
    APP_KB_VERSION.localeCompare("2.4.7", undefined, { numeric: true }) >= 0,
    `应用版本口径必须 >= 2.4.7，当前为 ${APP_KB_VERSION}`
  );

  const getMilestoneProgress = (projectId) => {
    const ms = useAppStore
      .getState()
      .milestones.filter((m) => m.projectId === projectId)
      .sort((a, b) => a.order - b.order);
    const done = ms.filter((m) => m.status === "done").length;
    const pct = ms.length > 0 ? Math.round((done / ms.length) * 100) : 0;
    return { ms, done, pct };
  };

  // ==================== 场景 1：今日驾驶勾 M1 条目 → 进度 33% → 点重算条目仍在且已勾选 → 项目陪跑页取消该任务 → 今日驾驶条目未勾选、进度 0% ====================
  const projId = "proj-v247-truth";
  useAppStore.getState().createUserProject({
    id: projId,
    name: "STM32 双向一致性验收工程",
    goal: "验证 dp-task-<taskId> 以 ProjectTask.status 为唯一真相源",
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
      peripherals: ["USART1"],
      structureSummary: "双向一致性测试工程",
      detectedFiles: [],
    },
  });

  const m1 = getMilestoneProgress(projId).ms[0];
  const m1Tasks = useAppStore
    .getState()
    .tasks.filter((t) => t.projectId === projId && t.milestoneId === m1.id);
  assert.equal(m1Tasks.length, 1, "模板项目 M1 应有 1 个任务");
  const m1Task = m1Tasks[0];
  const m1PlanId = `dp-task-${m1Task.id}`;

  // 1) 今日驾驶勾选 M1 条目 → 进度 33%、M2 变 in_progress
  useAppStore.getState().toggleDailyPlanItem(m1PlanId);
  let prog = getMilestoneProgress(projId);
  assert.equal(prog.pct, 33, `今日驾驶勾选 M1 后进度应为 33%，实际为 ${prog.pct}%`);
  assert.equal(prog.ms[0].status, "done");
  assert.equal(prog.ms[1].status, "in_progress");
  assert.equal(useAppStore.getState().tasks.find((t) => t.id === m1Task.id)?.status, "done");

  // 2) 点「重算」→ 已完成且有 override 的项目任务条目仍保留在今日计划且为已勾选
  useAppStore.getState().regenerateDailyPlan();
  let planItem = useAppStore.getState().dailyPlan.items.find((i) => i.id === m1PlanId);
  assert.ok(planItem, "点击重算后，已完成且有 override 的项目任务条目必须保留在今日计划中");
  assert.equal(planItem.completed, true, "点击重算后，该条目必须仍显示为已勾选");
  assert.equal(getMilestoneProgress(projId).pct, 33, "重算后里程碑进度仍应为 33%");

  // 3) 在项目陪跑页取消该任务（toggleTaskStatus）→ 今日驾驶条目未勾选、override.completed=false、进度回 0%
  useAppStore.getState().toggleTaskStatus(m1Task.id);
  const stAfterUncheck = useAppStore.getState();
  assert.equal(
    stAfterUncheck.tasks.find((t) => t.id === m1Task.id)?.status,
    "in_progress",
    "项目陪跑页取消任务后底层任务应回退为 in_progress"
  );
  assert.equal(
    stAfterUncheck.planItemOverrides[m1PlanId]?.completed,
    false,
    "toggleTaskStatus 取消任务时必须同步对应 override.completed 为 false"
  );
  planItem = stAfterUncheck.dailyPlan.items.find((i) => i.id === m1PlanId);
  assert.ok(planItem, "取消任务后条目应在今日驾驶中可见");
  assert.equal(planItem.completed, false, "项目陪跑页取消任务后，今日驾驶条目必须显示未勾选");
  prog = getMilestoneProgress(projId);
  assert.equal(prog.pct, 0, `取消任务后里程碑进度应回 0%，实际为 ${prog.pct}%`);
  assert.equal(prog.ms[0].status, "in_progress");
  assert.equal(prog.ms[1].status, "todo");

  // ==================== 场景 2：反向在项目陪跑页勾任务，今日驾驶同步显示已勾选 ====================
  useAppStore.getState().toggleTaskStatus(m1Task.id);
  const stAfterReCheck = useAppStore.getState();
  assert.equal(
    stAfterReCheck.tasks.find((t) => t.id === m1Task.id)?.status,
    "done",
    "项目陪跑页勾选任务后底层任务应为 done"
  );
  assert.equal(
    stAfterReCheck.planItemOverrides[m1PlanId]?.completed,
    true,
    "toggleTaskStatus 勾选任务时必须同步对应 override.completed 为 true"
  );
  planItem = stAfterReCheck.dailyPlan.items.find((i) => i.id === m1PlanId);
  assert.ok(planItem, "反向在项目陪跑页勾选任务后，条目应在今日驾驶保留显示");
  assert.equal(planItem.completed, true, "反向在项目陪跑页勾选任务后，今日驾驶必须同步显示已勾选");
  prog = getMilestoneProgress(projId);
  assert.equal(prog.pct, 33, `反向勾选后里程碑进度应为 33%，实际为 ${prog.pct}%`);

  // 额外验证：新建项目从未在今日驾驶操作过，直接从项目陪跑页勾选任务，今日驾驶也同步显示已勾选
  const proj2Id = "proj-v247-reverse-fresh";
  useAppStore.getState().createUserProject({
    id: proj2Id,
    name: "ESP32 反向首勾验证工程",
    goal: "直接从项目陪跑页勾选任务",
    path: "",
    projectType: "esp-idf",
    createdAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
    currentStep: "intake",
    profile: {
      chip: "ESP32-S3",
      buildCmd: "idf.py build",
      flashCmd: "idf.py flash",
      serialPort: "",
      baudRate: 115200,
      peripherals: ["UART0"],
      structureSummary: "反向首勾验证",
      detectedFiles: [],
    },
  });
  const freshM1 = getMilestoneProgress(proj2Id).ms[0];
  const freshTask = useAppStore
    .getState()
    .tasks.find((t) => t.projectId === proj2Id && t.milestoneId === freshM1.id);
  assert.ok(freshTask, "新项目 M1 应有任务");
  useAppStore.getState().toggleTaskStatus(freshTask.id);
  const freshPlanItem = useAppStore
    .getState()
    .dailyPlan.items.find((i) => i.id === `dp-task-${freshTask.id}`);
  assert.ok(freshPlanItem, "全新项目直接从项目陪跑页勾选任务后，今日驾驶应保留该条目");
  assert.equal(freshPlanItem.completed, true, "全新项目直接从项目陪跑页勾选任务后，今日驾驶应同步显示已勾选");
  assert.equal(getMilestoneProgress(proj2Id).pct, 33);

  console.log("[PASS v2.4.7] dp-task-<taskId> 以 ProjectTask.status 为唯一真相源双向一致性（含重算保留与反向勾选）全部通过");
} finally {
  await server.close();
}
