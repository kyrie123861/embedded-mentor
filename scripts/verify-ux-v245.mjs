import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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
  const { resolveExpertForPrompt, resolveEffectiveProvider } = await server.ssrLoadModule(
    "/src/lib/expertRouter.ts"
  );
  const { askExpertAgent, EXPERT_META } = await server.ssrLoadModule("/src/lib/llm.ts");
  const { useAppStore, APP_KB_VERSION } = await server.ssrLoadModule("/src/store/useAppStore.ts");

  assert.ok(
    APP_KB_VERSION.localeCompare("2.4.5", undefined, { numeric: true }) >= 0,
    `应用版本口径必须 >= 2.4.5，当前为 ${APP_KB_VERSION}`
  );

  // ==================== 1. 单对话框专家自动路由 + @指定 + 锁定 + 每专家模型覆盖 ====================
  const hwRoute = resolveExpertForPrompt("I2C 上拉电阻选 4.7k 还是 2.2k？3.3V 与 5V 电平转换怎么接？");
  const fwRoute = resolveExpertForPrompt("STM32 USART DMA IDLE 中断偶发 HardFault，怎么读 CFSR 寄存器定位？");
  const rosRoute = resolveExpertForPrompt("ROS 2 TF2 坐标树超时，以及 /dev/ttyUSB0 的 udev 固定名称规则怎么写？");
  const qaRoute = resolveExpertForPrompt("请给串口帧解析写边界测试用例和可机器判卷的 PASS/FAIL 验收标准");

  assert.equal(hwRoute.role, "hardware", "硬件问题应自动路由到硬件专家");
  assert.equal(hwRoute.source, "auto");
  assert.equal(fwRoute.role, "firmware", "固件问题应自动路由到固件专家");
  assert.equal(fwRoute.source, "auto");
  assert.equal(rosRoute.role, "linux-ros", "Linux/ROS 问题应自动路由到 Linux-ROS 专家");
  assert.equal(rosRoute.source, "auto");
  assert.equal(qaRoute.role, "testing", "测试验证问题应自动路由到测试验证专家");
  assert.equal(qaRoute.source, "auto");

  // 手动锁定专家
  const lockedRoute = resolveExpertForPrompt("请帮我看下这个串口收发问题", {
    lockedRole: "hardware",
  });
  assert.equal(lockedRoute.role, "hardware", "手动锁定硬件专家后应保持硬件视角");
  assert.equal(lockedRoute.source, "locked");

  // @手动指定优先级高于锁定
  const mentionRoute = resolveExpertForPrompt("@测试 请按边界用例检查这套串口协议", {
    lockedRole: "hardware",
  });
  assert.equal(mentionRoute.role, "testing", "@指定必须覆盖手动锁定");
  assert.equal(mentionRoute.source, "mention");
  assert.equal(mentionRoute.cleanPrompt, "请按边界用例检查这套串口协议");

  // 同一对话框连问硬件、固件、测试三类问题，验证回答视角与徽标均不同
  const dummyProvider = {
    id: "prov-offline-test",
    name: "DeepSeek",
    preset: "deepseek",
    apiFormat: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    availableModels: ["deepseek-chat"],
    isPrimary: true,
    hasKey: false,
    maskedKey: "",
    monthlyTokens: 0,
    estimatedCostCny: 0,
  };
  const emptyCtx = {
    devices: [],
    recentBugs: [],
    weakNodes: [],
    knowledgeDocs: useAppStore.getState().knowledgeDocs,
  };

  const hwAns = await askExpertAgent({
    expertRole: hwRoute.role,
    userPrompt: hwRoute.cleanPrompt,
    provider: dummyProvider,
    context: emptyCtx,
  });
  const fwAns = await askExpertAgent({
    expertRole: fwRoute.role,
    userPrompt: fwRoute.cleanPrompt,
    provider: dummyProvider,
    context: emptyCtx,
  });
  const qaAns = await askExpertAgent({
    expertRole: qaRoute.role,
    userPrompt: qaRoute.cleanPrompt,
    provider: dummyProvider,
    context: emptyCtx,
  });

  assert.ok(hwAns.content.includes(EXPERT_META.hardware.name), "硬件回复应体现硬件专家视角");
  assert.ok(fwAns.content.includes(EXPERT_META.firmware.name), "固件回复应体现固件专家视角");
  assert.ok(qaAns.content.includes(EXPERT_META.testing.name), "测试回复应体现测试验证专家视角");

  // 验证单对话框中 ExpertsPage 静态代码包含自动路由、@指定、锁定、专家徽标
  const expertsPageSrc = fs.readFileSync(path.resolve("src/pages/ExpertsPage.tsx"), "utf8");
  assert.ok(expertsPageSrc.includes("resolveExpertForPrompt"), "ExpertsPage 必须接入自动路由引擎");
  assert.ok(expertsPageSrc.includes("resolveEffectiveProvider"), "ExpertsPage 必须接入有效供应商回退");
  assert.ok(expertsPageSrc.includes("自动路由"), "ExpertsPage 必须提供默认自动路由模式");
  assert.ok(expertsPageSrc.includes("@硬件") && expertsPageSrc.includes("@测试"), "ExpertsPage 必须保留 @快捷指定");
  console.log("[PASS UX-1] 单对话框自动路由（硬件/固件/Linux-ROS/测试）、@指定、锁定与专家视角切换通过");

  // ==================== 2 & 3. 模板标注、跳过模板生成、里程碑自动推进 33%、计划自定义重算保留 ====================
  const store = useAppStore.getState();
  const tplProjId = "proj-ux245-tpl";
  store.createUserProject({
    id: tplProjId,
    name: "STM32 电机闭环控温节点",
    description: "7 天跑通串口与传感器闭环",
    projectType: "mcu",
    path: "",
    createdAt: "2026-06-01",
    currentStep: "intake",
    profile: {
      chip: "STM32F407VET6",
      toolchain: "gcc-cmake",
      buildCommand: "cmake --build build",
      flashCommand: "openocd",
      serialPort: "",
      baudRate: 115200,
      peripherals: ["USART1", "DMA2", "I2C1"],
      detectedFiles: [],
    },
  });

  let st = useAppStore.getState();
  const tplMilestones = st.milestones.filter((m) => m.projectId === tplProjId);
  const tplTasks = st.tasks.filter((t) => t.projectId === tplProjId);
  assert.equal(tplMilestones.length, 3, "默认模板应生成 3 个里程碑");
  assert.equal(tplTasks.length, 3, "默认模板应生成 3 个分属 M1/M2/M3 的模板任务");
  assert.ok(tplMilestones.every((m) => m.isTemplate === true), "模板里程碑必须标注 isTemplate=true");
  assert.ok(tplTasks.every((t) => t.isTemplate === true), "模板任务必须标注 isTemplate=true");
  assert.ok(
    st.dailyPlan.items.some((p) => p.isTemplate === true),
    "模板任务生成的计划条目应标注 isTemplate=true"
  );

  // 勾完 M1 全部任务 -> M1 变为 done，里程碑进度恰好 33% (1/3)
  const m1 = tplMilestones[0];
  const m1Tasks = tplTasks.filter((t) => t.milestoneId === m1.id);
  assert.ok(m1Tasks.length >= 1, "M1 必须有至少 1 个模板任务");
  for (const t of m1Tasks) {
    useAppStore.getState().toggleTaskStatus(t.id);
  }

  st = useAppStore.getState();
  const updatedMs = st.milestones.filter((m) => m.projectId === tplProjId);
  const doneCount = updatedMs.filter((m) => m.status === "done").length;
  const pct = Math.round((doneCount / updatedMs.length) * 100);
  assert.equal(updatedMs[0].status, "done", "勾完 M1 任务后 M1 状态必须自动推进为 done");
  assert.equal(updatedMs[1].status, "in_progress", "M1 完成后下一个里程碑 M2 应自动推进为 in_progress");
  assert.equal(pct, 33, `勾完 M1 后里程碑进度必须为 33%，实际为 ${pct}%`);

  // 验证跳过模板生成
  const blankProjId = "proj-ux245-blank";
  useAppStore.getState().createUserProject(
    {
      id: blankProjId,
      name: "纯空白自定义工程",
      description: "完全手动编排任务与里程碑",
      projectType: "esp32",
      path: "",
      createdAt: "2026-06-01",
      currentStep: "intake",
      profile: {
        chip: "ESP32-S3",
        toolchain: "esp-idf",
        buildCommand: "idf.py build",
        flashCommand: "idf.py flash",
        serialPort: "",
        baudRate: 115200,
        peripherals: [],
        detectedFiles: [],
      },
    },
    { skipTemplate: true }
  );
  st = useAppStore.getState();
  assert.equal(
    st.milestones.filter((m) => m.projectId === blankProjId).length,
    0,
    "选择跳过模板生成时不得自动生成里程碑"
  );
  assert.equal(
    st.tasks.filter((t) => t.projectId === blankProjId).length,
    0,
    "选择跳过模板生成时不得自动生成任务"
  );
  assert.equal(
    st.knowledgeNodes.filter((n) => n.projectId === blankProjId).length,
    0,
    "选择跳过模板生成时不得自动生成知识节点"
  );

  // 切回有模板的工程测试自定义计划、置顶、编辑、删除与重算保留
  useAppStore.getState().setActiveProject(tplProjId);
  const customItem = useAppStore.getState().addCustomPlanItem({
    title: "实测逻辑分析仪抓取 I2C NACK 波形",
    estimatedMinutes: 35,
    pinned: true,
  });
  assert.ok(customItem, "应成功新增自定义每日计划条目");
  useAppStore.getState().updateDailyPlanItem(customItem.id, {
    title: "实测逻辑分析仪抓取 I2C NACK 与 9-SCL 恢复波形",
    estimatedMinutes: 40,
  });

  // 刻意收紧每日上限并多次触发重算，验证自定义条目不被冲掉且保持置顶
  useAppStore.getState().setPlanMaxMinutes(30);
  useAppStore.getState().regenerateDailyPlan();
  useAppStore.getState().regenerateDailyPlan();

  st = useAppStore.getState();
  const kept = st.dailyPlan.items.find((p) => p.id === customItem.id);
  assert.ok(kept, "自定义计划条目在点击重算后必须仍然保留");
  assert.equal(kept.title, "实测逻辑分析仪抓取 I2C NACK 与 9-SCL 恢复波形", "编辑后的标题重算后必须保留");
  assert.equal(kept.estimatedMinutes, 40, "编辑后的时长重算后必须保留");
  assert.equal(kept.pinned, true, "置顶状态重算后必须保留");
  assert.equal(st.dailyPlan.items[0].id, customItem.id, "置顶条目必须排在今日计划首位");

  // 取消置顶与删除条目
  useAppStore.getState().togglePinDailyPlanItem(customItem.id);
  assert.equal(
    useAppStore.getState().dailyPlan.items.find((p) => p.id === customItem.id)?.pinned,
    false,
    "取消置顶应立即生效"
  );
  useAppStore.getState().deleteDailyPlanItem(customItem.id);
  useAppStore.getState().regenerateDailyPlan();
  assert.ok(
    !useAppStore.getState().dailyPlan.items.some((p) => p.id === customItem.id),
    "删除的自定义条目重算后不得复活"
  );

  // 测试里程碑与任务 CRUD（含手动任务选择所属里程碑）
  const mCustom = useAppStore.getState().addMilestone(tplProjId, "M4 实板 24 小时烤机验证");
  assert.ok(mCustom && !mCustom.isTemplate, "手动新增里程碑不得标为模板");
  useAppStore.getState().updateMilestone(mCustom.id, { title: "M4 实板 48 小时压力烤机" });
  assert.equal(
    useAppStore.getState().milestones.find((m) => m.id === mCustom.id)?.title,
    "M4 实板 48 小时压力烤机"
  );

  useAppStore.getState().addTask({
    projectId: tplProjId,
    milestoneId: mCustom.id,
    title: "连续 1000 帧压力收发零丢包",
    acceptanceCriteria: "串口回显 PASS 且错包计数为 0",
    status: "todo",
    source: "manual",
  });
  const addedTask = useAppStore
    .getState()
    .tasks.find((t) => t.title === "连续 1000 帧压力收发零丢包");
  assert.ok(addedTask, "手动新增任务应写入成功");
  assert.equal(addedTask.milestoneId, mCustom.id, "手动任务必须绑定到用户选择的所属里程碑");
  assert.ok(!addedTask.isTemplate, "手动新增任务不得标为模板");

  useAppStore.getState().updateTask(addedTask.id, {
    title: "连续 5000 帧压力收发零丢包",
  });
  assert.equal(
    useAppStore.getState().tasks.find((t) => t.id === addedTask.id)?.title,
    "连续 5000 帧压力收发零丢包"
  );

  // 勾完 M4 下的唯一任务，M4 自动推进为 done
  useAppStore.getState().toggleTaskStatus(addedTask.id);
  assert.equal(
    useAppStore.getState().milestones.find((m) => m.id === mCustom.id)?.status,
    "done",
    "手动里程碑下全部任务完成后，里程碑状态必须自动推进为 done"
  );

  // 删除任务和里程碑
  useAppStore.getState().deleteTask(addedTask.id);
  assert.ok(!useAppStore.getState().tasks.some((t) => t.id === addedTask.id));
  useAppStore.getState().deleteMilestone(mCustom.id);
  assert.ok(!useAppStore.getState().milestones.some((m) => m.id === mCustom.id));
  console.log("[PASS UX-2 & UX-3] 每日计划自定义/编辑/置顶/重算保留、模板标注、跳过模板、里程碑 CRUD 与自动推进 33% 全部通过");

  // ==================== 4. 带 Key 自定义供应商自动升主 + 专家页无 Key 自动回退 ====================
  // 初始状态下主供应商 DeepSeek 无 key
  st = useAppStore.getState();
  const initialPrimary = st.providers.find((p) => p.isPrimary);
  assert.equal(initialPrimary?.hasKey, false, "出厂初始主供应商应无 Key");

  const added1 = await useAppStore.getState().addCustomProvider({
    name: "我的自建中转网关",
    baseUrl: "https://relay.example.com/v1",
    model: "deepseek-chat",
    apiFormat: "openai",
    apiKey: "sk-custom-auto-promote-1234567890",
  });
  assert.equal(added1.ok, true);
  assert.equal(added1.promotedToPrimary, true, "主供应商无 key 时，带 key 新供应商必须自动升为主供应商");

  st = useAppStore.getState();
  const p1 = st.providers.find((p) => p.id === added1.providerId);
  assert.equal(p1?.isPrimary, true, "新供应商必须成为当前主供应商");
  assert.equal(p1?.hasKey, true);

  // 专家页直接解析有效供应商 -> 立即在线
  const effAfterAdd = resolveEffectiveProvider(st.providers, st.expertModelOverrides, "firmware");
  assert.equal(effAfterAdd.provider?.id, p1?.id, "新增带 key 供应商后专家页必须直接在线并使用该供应商");
  assert.equal(effAfterAdd.source, "primary");
  assert.equal(effAfterAdd.isFallback, false);

  // 再新增第二个带 key 供应商：因当前主供应商已有 key，不得抢占主供应商，但可用于单专家模型覆盖
  const added2 = await useAppStore.getState().addCustomProvider({
    name: "测试专家专用模型",
    baseUrl: "https://qa-relay.example.com/v1",
    model: "claude-sonnet-4-20250514",
    apiFormat: "anthropic",
    apiKey: "sk-ant-custom-override-1234567890",
  });
  assert.equal(added2.ok, true);
  assert.equal(added2.promotedToPrimary, false, "主供应商已有 key 时，不抢占原主供应商");

  useAppStore.getState().setExpertModelOverride("testing", added2.providerId);
  st = useAppStore.getState();
  const effTestingOverride = resolveEffectiveProvider(st.providers, st.expertModelOverrides, "testing");
  assert.equal(effTestingOverride.provider?.id, added2.providerId, "每专家模型覆盖配置必须继续生效");
  assert.equal(effTestingOverride.source, "override");

  // 若用户手动把主供应商切回一个无 key 的预设，且某专家覆盖也指向无 key 预设 -> 专家页必须自动回退到有 key 的供应商
  useAppStore.getState().setPrimaryProvider("prov-deepseek");
  useAppStore.getState().setExpertModelOverride("hardware", "prov-qwen");
  st = useAppStore.getState();
  const effFallback = resolveEffectiveProvider(st.providers, st.expertModelOverrides, "hardware");
  assert.equal(effFallback.provider?.hasKey, true, "有效供应商无 key 时必须回退到有 key 的供应商");
  assert.equal(effFallback.isFallback, true);
  assert.equal(effFallback.source, "fallback");
  assert.equal(effFallback.provider?.id, added1.providerId);

  console.log("[PASS UX-4] 带 Key 自定义供应商自动设为主供应商、专家模型覆盖继续生效、无 Key 自动回退全部通过");
  console.log("\n=== ALL v2.4.5 UX ACCEPTANCE CHECKS PASSED ===");
} finally {
  await server.close();
}
