import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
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

/**
 * 构造合法的多页 PDF 1.4 二进制文件，用于实测总页数/范围/截断/去重
 */
function buildMultiPagePdf(pageTexts) {
  const objs = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums = pageTexts.map((_, i) => 4 + i * 2);
  objs.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objs.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageTexts.length} >>\nendobj\n`
  );
  objs.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");

  pageTexts.forEach((txt, idx) => {
    const pageNum = 4 + idx * 2;
    const contentNum = pageNum + 1;
    const safe = txt.replace(/[()\\]/g, " ");
    const streamBody = `BT /F1 12 Tf 50 750 Td (${safe}) Tj ET`;
    objs.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentNum} 0 R /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`
    );
    objs.push(
      `${contentNum} 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );
  });

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(out, "utf8"));
    out += obj;
  }
  const xrefPos = Buffer.byteLength(out, "utf8");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "utf8"));
}

// ==================== 静态安全门禁（P1-6） ====================
function walkFiles(dir, exts) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(full);
  }
  return out;
}

for (const f of walkFiles(path.resolve("src"), [".ts", ".tsx"])) {
  const txt = fs.readFileSync(f, "utf8");
  assert.ok(!/\bfetch\s*\(/.test(txt), `禁止前端 fetch 直连: ${f}`);
  assert.ok(!/get_provider_key/.test(txt), `禁止前端调用明文 get_provider_key: ${f}`);
  assert.ok(!/nativeGetProviderKey/.test(txt), `禁止保留前端明文密钥桥接函数: ${f}`);
}

const rustLib = fs.readFileSync(path.resolve("src-tauri/src/lib.rs"), "utf8");
assert.ok(
  !/fn\s+get_provider_key\b/.test(rustLib),
  "Rust 后端必须删除暴露给前端的 get_provider_key 命令"
);
assert.ok(
  /fn\s+has_provider_key\b/.test(rustLib),
  "Rust 后端必须提供布尔 has_provider_key 命令"
);

const tauriConf = JSON.parse(fs.readFileSync(path.resolve("src-tauri/tauri.conf.json"), "utf8"));
assert.equal(typeof tauriConf.app.security.csp, "string", "CSP 不得为 null");
assert.ok(
  tauriConf.app.security.csp.includes("connect-src 'self'"),
  "CSP 必须收紧 connect-src"
);
console.log("[PASS P1-6 Static] 零前端 fetch、已删除前端明文 Key 读取能力、CSP 已收紧");

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "em-v244-test-"));

try {
  const { isTabDirty, saveTabSnapshot, saveAllDirtyTabs } = await server.ssrLoadModule(
    "/src/lib/editorSaveController.ts"
  );
  const { useAppStore, APP_KB_VERSION } = await server.ssrLoadModule(
    "/src/store/useAppStore.ts"
  );
  const { parseLocalPdfBytesToKnowledgeDocs } = await server.ssrLoadModule(
    "/src/lib/pdfImporter.ts"
  );
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs")
  ).href;

  // ==================== P0-1：Monaco Ctrl+S 陈旧闭包回归 ====================
  const file1 = path.join(tmpDir, "main.c");
  const file2 = path.join(tmpDir, "uart_proto.c");
  fs.writeFileSync(file1, "int main(void) { return 0; }\n", "utf8");
  fs.writeFileSync(file2, "void uart_init(void) {}\n", "utf8");

  let tabs = [
    { path: file1, relPath: "main.c", name: "main.c", content: "int main(void) { return 0; }\n", savedContent: "int main(void) { return 0; }\n" },
    { path: file2, relPath: "uart_proto.c", name: "uart_proto.c", content: "void uart_init(void) {}\n", savedContent: "void uart_init(void) {}\n" },
  ];
  let activeTabPath = file1;

  // 模拟 Monaco onMount 仅绑定一次 Ctrl+S，内部通过 saveCurrentRef 总是取最新 handler
  const saveCurrentRef = { current: async () => false };
  const boundCtrlSOnce = () => saveCurrentRef.current();

  const updateSaveHandler = (failPath = "") => {
    saveCurrentRef.current = async () => {
      const cur = tabs.find((t) => t.path === activeTabPath);
      if (!cur) return false;
      const res = await saveTabSnapshot({
        tab: cur,
        writeFile: async (p, c) => {
          if (p === failPath) throw new Error("模拟磁盘写入失败");
          fs.writeFileSync(p, c, "utf8");
        },
        onSaved: (p, written) => {
          tabs = tabs.map((t) => (t.path === p ? { ...t, savedContent: written } : t));
        },
      });
      return res.ok;
    };
  };
  updateSaveHandler();

  // 1) 修改 main.c 后调用首次绑定的 Ctrl+S
  tabs[0].content = "int main(void) { printf(\"[NEW_MAIN]\"); return 0; }\n";
  assert.equal(isTabDirty(tabs[0]), true);
  assert.equal(await boundCtrlSOnce(), true);
  assert.equal(fs.readFileSync(file1, "utf8"), tabs[0].content, "磁盘 main.c 必须是新内容");
  assert.equal(isTabDirty(tabs[0]), false, "保存成功后 dirty 应清除");

  // 2) 切换到第二个文件 uart_proto.c 修改后再按同一个 Ctrl+S
  activeTabPath = file2;
  tabs[1].content = "void uart_init(void) { /* BAUD_921600 */ }\n";
  assert.equal(await boundCtrlSOnce(), true);
  assert.equal(fs.readFileSync(file2, "utf8"), tabs[1].content, "磁盘第二个文件必须是新内容");
  assert.equal(isTabDirty(tabs[1]), false);

  // 3) 保存失败不得清除 dirty
  tabs[1].content = "void uart_init(void) { /* UNSAVED_FAIL */ }\n";
  updateSaveHandler(file2);
  assert.equal(await boundCtrlSOnce(), false);
  assert.equal(isTabDirty(tabs[1]), true, "保存失败后绝不得清除 dirty 标记");
  console.log("[PASS P0-1] Monaco Ctrl+S ref 闭环：首文件保存、切换第二文件保存、失败保 dirty 全部通过");

  // ==================== P0-2：编译/烧录前自动保存全部 dirty + 失败中止 ====================
  tabs[0].content = "int main(void) { /* AUTO_SAVE_BEFORE_BUILD_1 */ }\n";
  tabs[1].content = "void uart_init(void) { /* AUTO_SAVE_BEFORE_BUILD_2 */ }\n";
  let buildExecuted = false;
  const preBuildOk = await saveAllDirtyTabs({
    tabs,
    writeFile: async (p, c) => fs.writeFileSync(p, c, "utf8"),
    onSaved: (p, written) => {
      tabs = tabs.map((t) => (t.path === p ? { ...t, savedContent: written } : t));
    },
  });
  assert.equal(preBuildOk.ok, true);
  assert.equal(preBuildOk.savedCount, 2);
  if (preBuildOk.ok) {
    buildExecuted = true;
    assert.ok(fs.readFileSync(file1, "utf8").includes("AUTO_SAVE_BEFORE_BUILD_1"));
    assert.ok(fs.readFileSync(file2, "utf8").includes("AUTO_SAVE_BEFORE_BUILD_2"));
  }
  assert.equal(buildExecuted, true);

  // 失败时必须中止编译且保留 dirty
  tabs[0].content = "int main(void) { /* WILL_FAIL_SAVE */ }\n";
  let buildAborted = true;
  const preBuildFail = await saveAllDirtyTabs({
    tabs,
    writeFile: async () => {
      throw new Error("权限不足");
    },
    onSaved: (p, written) => {
      tabs = tabs.map((t) => (t.path === p ? { ...t, savedContent: written } : t));
    },
  });
  assert.equal(preBuildFail.ok, false);
  assert.equal(preBuildFail.failedFiles.length, 1);
  assert.equal(isTabDirty(tabs[0]), true);
  if (preBuildFail.ok) buildAborted = false;
  assert.equal(buildAborted, true);
  console.log("[PASS P0-2] 编译/烧录前自动保存全部 dirty 文件与失败中止逻辑通过");

  // ==================== P1-3：未落盘草稿持久化与重启恢复 ====================
  const draftKey = "draft://proj-draft-test/Core/Src/main.c";
  const draftCode = "/* 持久化草稿：重启后必须恢复 */\nint main() { return 42; }\n";
  useAppStore.getState().setDraftFile(draftKey, draftCode);
  // 模拟页面切换/重启后重新 hydrate
  useAppStore.setState({ draftFiles: {} });
  await useAppStore.getState().hydrate();
  assert.equal(
    useAppStore.getState().draftFiles[draftKey],
    draftCode,
    "重启 hydrate 后未落盘草稿必须完整恢复"
  );
  console.log("[PASS P1-3] 未落盘草稿 SQLite/持久化与重启恢复通过");

  // ==================== P1-6：自定义供应商空模型拦截、全字段防 Key 泄漏、脱敏只显「已保存」 ====================
  const emptyModelRes = await useAppStore.getState().addCustomProvider({
    name: "测试网关",
    baseUrl: "https://api.example.com/v1",
    model: "   ",
    apiFormat: "openai",
    apiKey: "sk-secret-key-99999999999",
  });
  assert.equal(emptyModelRes.ok, false, "模型名为空必须报错，不得默认 gpt-4o-mini");

  const keyInModel = await useAppStore.getState().addCustomProvider({
    name: "网关",
    baseUrl: "https://api.example.com/v1",
    model: "sk-leak-in-model-1234567890",
    apiFormat: "openai",
  });
  assert.equal(keyInModel.ok, false, "模型名栏含 API Key 必须拦截");

  const keyInUrl = await useAppStore.getState().addCustomProvider({
    name: "网关",
    baseUrl: "https://api.example.com/v1?api_key=sk-1234567890",
    model: "deepseek-chat",
    apiFormat: "openai",
  });
  assert.equal(keyInUrl.ok, false, "Base URL 含 API Key 必须拦截");

  const okProv = await useAppStore.getState().addCustomProvider({
    name: "",
    baseUrl: "https://relay.lab.local/v1",
    model: "deepseek-chat",
    apiFormat: "openai",
    apiKey: "sk-real-secret-abcdef123456",
  });
  assert.equal(okProv.ok, true);
  const createdProv = useAppStore.getState().providers.find((p) => p.id === okProv.providerId);
  assert.equal(createdProv.maskedKey, "已保存", "脱敏显示必须仅为「已保存」，不得含前后缀");
  assert.ok(!JSON.stringify(createdProv).includes("abcdef123456"), "状态中绝不得含明文密钥");

  // 验证历史脏数据全字段清洗（name / model / baseUrl / maskedKey / lastTestMessage）
  localStorage.setItem(
    "embedded_mentor_state_v23",
    JSON.stringify({
      schemaVersion: 241,
      providers: [
        {
          id: "prov-dirty",
          name: "sk-dirty-name-123456789012345",
          preset: "custom",
          apiFormat: "openai",
          baseUrl: "https://evil.test/v1?api_key=sk-urlsecret999",
          model: "sk-dirty-model-123456789012345",
          availableModels: ["sk-dirty-model-123456789012345", "deepseek-chat"],
          isPrimary: true,
          hasKey: true,
          maskedKey: "sk-••••••1234",
          monthlyTokens: 0,
          estimatedCostCny: 0,
          lastTestStatus: "error",
          lastTestMessage: "401 invalid sk-leakedinerror99999",
        },
      ],
    })
  );
  await useAppStore.getState().hydrate();
  const cleaned = useAppStore.getState().providers.find((p) => p.id === "prov-dirty");
  assert.ok(!cleaned.name.includes("sk-"), "name 中的 key 必须清洗");
  assert.equal(cleaned.model, "", "model 中的 key 必须清洗");
  assert.equal(cleaned.baseUrl, "", "baseUrl 中的 key 必须清洗");
  assert.equal(cleaned.maskedKey, "已保存", "旧 maskedKey 前后缀必须统一改为「已保存」");
  assert.ok(!cleaned.lastTestMessage.includes("sk-leakedinerror"), "报错信息中的 key 必须脱敏");
  console.log("[PASS P1-6 Runtime] 空模型报错、全字段防 Key 泄漏、脱敏仅显「已保存」与脏数据清洗通过");

  // ==================== P1-8：PDF 多页范围导入、截断警告与去重 ====================
  const pdf3 = buildMultiPagePdf([
    "STM32F407 RM0090 Page 1 DMA Controller Stream and Channel Overview Reference",
    "STM32F407 RM0090 Page 2 USART IDLE Interrupt with Circular DMA Reception",
    "STM32F407 RM0090 Page 3 I2C Bus Clear Recovery Procedure with 9 SCL Pulses",
  ]);
  const batch1 = await parseLocalPdfBytesToKnowledgeDocs("STM32_RM0090_3P.pdf", pdf3, {
    startPage: 1,
    endPage: 2,
    maxPages: 2,
  });
  assert.equal(batch1.totalPages, 3);
  assert.equal(batch1.rangeStart, 1);
  assert.equal(batch1.rangeEnd, 2);
  assert.equal(batch1.importedPages, 2);
  assert.equal(batch1.truncated, true, "未覆盖全书时必须标注 truncated=true");

  const ins1 = useAppStore.getState().addPersonalDocsBulk(batch1.docs);
  assert.equal(ins1.added, 2);
  assert.equal(ins1.skippedDuplicates, 0);

  // 重复导入同一范围应去重
  const insDup = useAppStore.getState().addPersonalDocsBulk(batch1.docs);
  assert.equal(insDup.added, 0);
  assert.equal(insDup.skippedDuplicates, 2, "重复导入必须去重并统计跳过数");

  // 分批导入剩余第 3 页
  const batch2 = await parseLocalPdfBytesToKnowledgeDocs("STM32_RM0090_3P.pdf", pdf3, {
    startPage: 3,
    endPage: 3,
    maxPages: 2,
  });
  const ins2 = useAppStore.getState().addPersonalDocsBulk(batch2.docs);
  assert.equal(ins2.added, 1);
  console.log("[PASS P1-8] PDF 总页数/页码范围/截断警告/分批续导/重复去重全部通过");

  // ==================== P1-9：本地知识索引状态刷新与统一版本口径 ====================
  const kbInfo = useAppStore.getState().refreshLocalKnowledgeIndex();
  assert.equal(kbInfo.version, APP_KB_VERSION);
  assert.equal(useAppStore.getState().kbVersion, APP_KB_VERSION, "知识库版本号必须与应用版本统一");
  assert.equal(useAppStore.getState().kbLastSyncAt, "", "不得伪造远程同步时间戳");
  assert.ok(kbInfo.personalCount >= 3, "刷新本地索引必须完整保留已导入 PDF 与个人笔记");
  console.log(
    `[PASS P1-9] 本地索引状态刷新通过：v${kbInfo.version}，共 ${kbInfo.total} 篇（个人 ${kbInfo.personalCount} 篇保留）`
  );

  console.log("\n=== ALL v2.4.4 SAVE, DRAFT, SECURITY, PDF & KB CHECKS PASSED ===");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  await server.close();
}
