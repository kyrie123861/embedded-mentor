import assert from "node:assert/strict";
import fs from "node:fs";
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
 * 构造一个合法的标准 1 页 PDF 1.4 二进制文件（含真实可读文本流，无外部依赖）
 */
function buildMinimalValidPdf(textLine) {
  const safeText = textLine.replace(/[()\\]/g, " ");
  const streamBody = `BT /F1 12 Tf 50 750 Td (${safeText}) Tj ET`;
  const objs = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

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

// 1. 静态检查：src/ 下严禁出现前端 fetch( 直连模型 API
function walkSrc(dir) {
  const res = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) res.push(...walkSrc(full));
    else if (/\.(ts|tsx)$/.test(ent.name)) res.push(full);
  }
  return res;
}

const srcFiles = walkSrc(path.resolve("src"));
for (const f of srcFiles) {
  const txt = fs.readFileSync(f, "utf8");
  assert.ok(
    !/\bfetch\s*\(/.test(txt),
    `[IO-Gate] 禁止前端 fetch 直连：在 ${f} 中检测到 fetch(`
  );
}
console.log("[PASS V1] 全仓 src/ 静态扫描：0 处前端 fetch() 直连，模型请求已全部收口至 Rust 后端");

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { useAppStore, looksLikeApiKey, buildSafeProviderName } = await server.ssrLoadModule(
    "/src/store/useAppStore.ts"
  );
  const { parseLocalPdfBytesToKnowledgeDocs } = await server.ssrLoadModule(
    "/src/lib/pdfImporter.ts"
  );
  // Node SSR 环境下指定绝对 file:// worker 路径（桌面端 Vite 生产构建直接由内置 assets 提供）
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs")
  ).href;

  // 2. 自定义供应商：严格字段对应 + Key 防泄漏到名称 + 默认名 + 超长截断 + hydrate 清洗
  assert.equal(looksLikeApiKey("sk-1234567890abcdef12345678"), true);
  assert.equal(looksLikeApiKey("实验室网关"), false);
  assert.equal(
    buildSafeProviderName("", "https://api.siliconflow.cn/v1", 0),
    "自定义供应商 (api.siliconflow.cn)"
  );

  const leakRes = await useAppStore.getState().addCustomProvider({
    name: "sk-proj-secret-key-must-never-leak-123456",
    baseUrl: "https://api.example.com/v1",
    model: "deepseek-chat",
    apiFormat: "openai",
    apiKey: "",
  });
  assert.equal(leakRes.ok, false, "名称栏误填 API Key 必须拦截");

  const okCustom = await useAppStore.getState().addCustomProvider({
    name: "",
    baseUrl: "https://relay.example.org/v1",
    model: "qwen-plus",
    apiFormat: "openai",
    apiKey: "sk-real-secret-token-abcdef987654",
  });
  assert.equal(okCustom.ok, true, "空名称应自动赋默认名并创建成功");
  const addedProv = useAppStore
    .getState()
    .providers.find((p) => p.id === okCustom.providerId);
  assert.ok(addedProv);
  assert.equal(addedProv.name, "自定义供应商 (relay.example.org)");
  assert.equal(addedProv.hasKey, true);
  assert.ok(
    !addedProv.name.includes("sk-real") && !addedProv.maskedKey.includes("secret-token"),
    "API Key 永不得明文出现在名称或脱敏字段"
  );

  // 模拟旧脏数据里名称误存了 sk-... 密钥，验证 hydrate 自动清洗
  localStorage.setItem(
    "embedded_mentor_state_v23",
    JSON.stringify({
      schemaVersion: 241,
      providers: [
        {
          id: "prov-legacy-leak",
          name: "sk-legacy-leaked-key-99999999999999",
          preset: "custom",
          apiFormat: "openai",
          baseUrl: "https://gw.demo.io/v1",
          model: "gpt-4o-mini",
          availableModels: ["gpt-4o-mini"],
          isPrimary: true,
          hasKey: true,
          maskedKey: "sk-••••••9999",
          monthlyTokens: 0,
          estimatedCostCny: 0,
          lastTestStatus: "idle",
        },
      ],
    })
  );
  await useAppStore.getState().hydrate();
  const healed = useAppStore.getState().providers.find((p) => p.id === "prov-legacy-leak");
  assert.ok(healed && !healed.name.startsWith("sk-"), "hydrate 必须清洗历史泄漏到名称中的 Key");
  assert.equal(healed.name, "自定义供应商 (gw.demo.io)");
  console.log("[PASS V2] 自定义供应商防串位/防 Key 明文泄漏/自动默认名/历史脏数据清洗校验通过");

  // 3. 真实 PDF 二进制字节流按页解析检验
  const pdfBytes = buildMinimalValidPdf(
    "STM32F407 RM0090 DMA Controller Circular Buffer UART IDLE Interrupt Configuration Guide"
  );
  const pdfRes = await parseLocalPdfBytesToKnowledgeDocs("STM32F407_RM0090_Manual.pdf", pdfBytes, 10);
  assert.equal(pdfRes.totalPages, 1, "应识别真实 PDF 总页数=1");
  assert.equal(pdfRes.importedPages, 1, "应成功提取第 1 页正文");
  assert.equal(pdfRes.docs[0].chipFamily, "STM32/Cortex-M");
  assert.equal(pdfRes.docs[0].peripheral, "DMA");
  assert.ok(pdfRes.docs[0].content.includes("STM32F407 RM0090 DMA"));
  console.log(
    `[PASS V3] 真实 PDF 二进制解析通过：${pdfRes.fileName} (${pdfRes.importedPages}/${pdfRes.totalPages} 页, chip=${pdfRes.docs[0].chipFamily}, periph=${pdfRes.docs[0].peripheral})`
  );

  // 4. 采纳推荐项目不得伪造虚假本地磁盘路径
  useAppStore.getState().adoptRecommendedProject({
    tier: "练手",
    title: "STM32 串口采集节点",
    goal: "测试草稿态",
    estimatedDays: 3,
    estimatedCostCny: 0,
    skillsTrained: ["UART"],
    missingDevices: [],
    milestones: ["M1"],
  });
  const adopted = useAppStore.getState().projects[0];
  assert.equal(adopted.path, "", "未选真实目录的新建/采纳项目 path 必须为空字符串（明确草稿态）");
  console.log("[PASS V4] 新建/采纳项目未选目录明确进入草稿态（path=\"\"），杜绝假路径 os error 3");

  console.log("\n=== ALL REAL IO FRONTEND & CONTRACT CHECKS PASSED ===");
} finally {
  await server.close();
}
