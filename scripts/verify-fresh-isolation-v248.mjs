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
  const { APP_KB_VERSION } = await server.ssrLoadModule("/src/store/useAppStore.ts");
  assert.equal(APP_KB_VERSION, "2.4.8", "应用版本口径必须递增到 2.4.8");

  const rustSrc = fs.readFileSync(path.resolve("src-tauri/src/lib.rs"), "utf8");
  assert.ok(rustSrc.includes("pub struct FreshSessionState"), "必须定义 FreshSessionState 管理 --fresh 隔离会话");
  assert.ok(rustSrc.includes("fn resolve_app_db_path"), "必须按 normal/--fresh 分流数据库路径");
  assert.ok(rustSrc.includes("fn cleanup_fresh_db"), "必须提供 --fresh 临时库清理函数");
  assert.ok(rustSrc.includes("tauri::RunEvent::Exit"), "必须在退出事件中清理 --fresh 临时数据库");
  assert.ok(rustSrc.includes("PASS IO-7"), "实机 --self-test-io 必须包含 IO-7 --fresh 隔离闭环自检");
  assert.ok(
    rustSrc.includes("read_provider_key_for_session"),
    "--fresh 模式下的 API Key 读写也必须与正式 keyring 隔离"
  );

  console.log("[PASS v2.4.8] --fresh 临时库/密钥隔离与退出清理静态契约校验通过");
} finally {
  await server.close();
}
