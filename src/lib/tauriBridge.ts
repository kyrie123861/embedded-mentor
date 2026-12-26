/**
 * Tauri 2 原生能力桥接层
 * - 桌面端运行：通过 @tauri-apps/api 调用 src-tauri Rust 命令
 *   （Windows 凭据管理器只写不读明文、真实目录树/文件读写、冲突检测、另存为/打开对话框、
 *    Rust WinHTTP 大模型直连与 SSE 流式输出、实时串口流、异步可取消构建/烧录、SQLite）
 * - 严格禁止前端获取明文 API Key，后端仅暴露 has_provider_key 布尔查询
 */
import type { ProjectProfile, ProjectType } from "@/types/models";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// ---------- 1. 系统凭据管理器（前端永不读取明文 Key，仅允许写入/删除/布尔存在检查） ----------
const SESSION_HAS_KEY = new Set<string>();

export async function nativeSetProviderKey(providerId: string, apiKey: string): Promise<void> {
  const clean = apiKey.trim();
  if (isTauriRuntime()) {
    await tauriInvoke("set_provider_key", { providerId, apiKey: clean });
    return;
  }
  if (clean) SESSION_HAS_KEY.add(providerId);
  else SESSION_HAS_KEY.delete(providerId);
}

export async function nativeHasProviderKey(providerId: string): Promise<boolean> {
  if (isTauriRuntime()) {
    return tauriInvoke<boolean>("has_provider_key", { providerId });
  }
  return SESSION_HAS_KEY.has(providerId);
}

export async function nativeDeleteProviderKey(providerId: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("delete_provider_key", { providerId });
    return;
  }
  SESSION_HAS_KEY.delete(providerId);
}

// ---------- 2. 硬件工程自动识别、文件夹选择、冲突检测与真落盘 ----------
export async function nativePickProjectFolder(): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("pick_project_folder");
  }
  return null;
}

export async function nativePickOpenFile(
  title: string,
  filter: string
): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("pick_open_file", { title, filter });
  }
  return null;
}

export async function nativePickSaveFile(
  title: string,
  defaultName: string,
  filter: string
): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("pick_save_file", { title, defaultName, filter });
  }
  return null;
}

export async function nativePathExistsDir(path: string): Promise<boolean> {
  if (!path.trim()) return false;
  if (isTauriRuntime()) {
    return tauriInvoke<boolean>("path_exists_dir", { path });
  }
  return false;
}

export async function nativeCheckWorkspaceConflicts(
  rootPath: string,
  relPaths: string[]
): Promise<string[]> {
  if (!rootPath.trim() || relPaths.length === 0) return [];
  if (isTauriRuntime()) {
    return tauriInvoke<string[]>("check_workspace_conflicts", { rootPath, relPaths });
  }
  return [];
}

export async function nativeInitProjectWorkspace(
  rootPath: string,
  projectName: string,
  chip: string,
  projectType: string
): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("init_project_workspace", {
      rootPath,
      projectName,
      chip,
      projectType,
    });
  }
  return rootPath;
}

export async function nativeReadTextFile(path: string): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("read_text_file", { path });
  }
  throw new Error("当前为浏览器预览模式，无法直接读取任意本地路径");
}

export async function nativeReadBinaryFileBytes(path: string): Promise<Uint8Array> {
  if (!isTauriRuntime()) {
    throw new Error("当前为浏览器预览模式，无法直接读取任意本地路径");
  }
  const b64 = await tauriInvoke<string>("read_binary_file_base64", { path });
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

export async function nativeWriteTextFile(path: string, content: string): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("write_text_file", { path, content });
  }
  throw new Error("当前为浏览器预览模式，无法直接写入指定磁盘路径");
}

export async function nativeExportTextFile(
  defaultName: string,
  content: string,
  filter = "所有文件 (*.*)|*.*",
  mime = "text/plain;charset=utf-8"
): Promise<{ saved: boolean; path?: string; cancelled?: boolean }> {
  if (isTauriRuntime()) {
    const picked = await nativePickSaveFile("导出文件", defaultName, filter);
    if (!picked) {
      return { saved: false, cancelled: true };
    }
    const written = await nativeWriteTextFile(picked, content);
    return { saved: true, path: written };
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return { saved: true, path: `${defaultName} (浏览器下载)` };
}

export interface DetectedProjectResult {
  projectType: ProjectType;
  suggestedName: string;
  profile: ProjectProfile;
}

export async function nativeDetectProject(path: string): Promise<DetectedProjectResult> {
  const clean = path.trim();
  if (!clean) {
    throw new Error("请先选择或填写本地工程目录路径");
  }
  if (isTauriRuntime()) {
    return tauriInvoke<DetectedProjectResult>("detect_hardware_project", { path: clean });
  }
  const lower = clean.toLowerCase();
  const folderName = clean.split(/[\\/]/).filter(Boolean).pop() || "未命名硬件工程";

  if (lower.includes("keil") || lower.includes("uvproj")) {
    return {
      projectType: "keil",
      suggestedName: folderName,
      profile: {
        chip: "STM32 (Keil MDK)",
        buildCmd: "UV4.exe -b project.uvprojx -o build.log",
        flashCmd: "UV4.exe -f project.uvprojx -o flash.log",
        serialPort: "",
        baudRate: 115200,
        peripherals: ["USART1", "GPIO", "TIM"],
        structureSummary: "检测到 Keil MDK 工程特征 (.uvprojx)",
        detectedFiles: ["project.uvprojx"],
      },
    };
  }
  if (lower.includes("pio") || lower.includes("platformio") || lower.includes("esp")) {
    return {
      projectType: "platformio",
      suggestedName: folderName,
      profile: {
        chip: lower.includes("esp") ? "ESP32-S3 (PlatformIO)" : "PlatformIO Target MCU",
        buildCmd: "pio run",
        flashCmd: "pio run -t upload",
        serialPort: "",
        baudRate: 115200,
        peripherals: ["UART0", "I2C", "SPI", "Wi-Fi"],
        structureSummary: "检测到 PlatformIO 工程特征 (platformio.ini)",
        detectedFiles: ["platformio.ini", "src/main.cpp"],
      },
    };
  }
  if (lower.includes("ros") || lower.includes("nav")) {
    return {
      projectType: "ros2",
      suggestedName: folderName,
      profile: {
        chip: "Linux / ROS 2 上位机工程",
        buildCmd: "colcon build --symlink-install",
        flashCmd: "ros2 launch bringup.launch.py",
        serialPort: "",
        baudRate: 115200,
        peripherals: ["UART", "USB Lidar", "Camera"],
        structureSummary: "检测到 ROS 2 工作空间特征 (package.xml)",
        detectedFiles: ["package.xml", "src/"],
      },
    };
  }
  if (lower.includes("stm32") || lower.includes("cmake")) {
    return {
      projectType: "cmake",
      suggestedName: folderName,
      profile: {
        chip: "STM32 Cortex-M (CMake 工程)",
        buildCmd: "cmake --build build",
        flashCmd:
          'openocd -f interface/stlink.cfg -f target/stm32f1x.cfg -c "program build/firmware.elf verify reset exit"',
        serialPort: "",
        baudRate: 115200,
        peripherals: ["USART1", "TIM", "I2C1"],
        structureSummary: "检测到 CMake 嵌入式工程特征 (CMakeLists.txt)",
        detectedFiles: ["CMakeLists.txt"],
      },
    };
  }
  return {
    projectType: "generic",
    suggestedName: folderName,
    profile: {
      chip: "通用硬件工程（已安全降级）",
      buildCmd: "",
      flashCmd: "",
      serialPort: "",
      baudRate: 115200,
      peripherals: [],
      structureSummary: "已降级为通用工程模式，可在工程档案中补充构建/烧录命令。",
      detectedFiles: [],
    },
  };
}

// ---------- 3. 文件树与源码读写（真落盘 vs SQLite 持久化草稿明确区分） ----------
export interface FileTreeNode {
  name: string;
  path: string;
  relPath: string;
  isDir: boolean;
  children?: FileTreeNode[];
}

export interface ProjectTreeLoadResult {
  nodes: FileTreeNode[];
  isDraft: boolean;
  reason?: string;
}

const VIRTUAL_FILES = new Map<string, string>();

export function isDraftVirtualPath(path: string): boolean {
  return path.startsWith("draft://");
}

export function getDefaultDraftFiles(
  projectIdOrKey: string,
  fallbackChip: string
): Array<{ path: string; relPath: string; name: string; content: string }> {
  const key = projectIdOrKey || "draft";
  return [
    {
      path: `draft://${key}/Core/Src/main.c`,
      relPath: "Core/Src/main.c",
      name: "main.c",
      content: `/* ${fallbackChip} 草稿代码（已自动持久化至应用数据库，点击上方「绑定目录落盘」或「另存为」写入磁盘） */\n#include <stdint.h>\n#include <stdio.h>\n\nint main(void) {\n    // 初始化时钟与串口\n    printf("[BOOT_OK] %s ready\\r\\n", "${fallbackChip}");\n    while (1) {\n        // 主循环任务\n    }\n}\n`,
    },
    {
      path: `draft://${key}/Core/Src/uart_proto.c`,
      relPath: "Core/Src/uart_proto.c",
      name: "uart_proto.c",
      content: `#include <stdint.h>\n#include <stddef.h>\n\n#define BUF_SIZE 256\nstatic uint8_t rx_buf[BUF_SIZE];\nstatic volatile uint16_t write_pos = 0;\nstatic uint16_t read_pos = 0;\n\nvoid uart_idle_process(void) {\n    uint16_t len = (write_pos >= read_pos)\n        ? (write_pos - read_pos)\n        : (BUF_SIZE - read_pos + write_pos);\n    if (len == 0) return;\n    read_pos = write_pos;\n}\n`,
    },
    {
      path: `draft://${key}/CMakeLists.txt`,
      relPath: "CMakeLists.txt",
      name: "CMakeLists.txt",
      content: `cmake_minimum_required(VERSION 3.20)\nproject(embedded_firmware C)\nadd_executable(firmware.elf Core/Src/main.c Core/Src/uart_proto.c)\n`,
    },
  ];
}

function buildDraftTree(
  projectIdOrKey: string,
  fallbackChip: string,
  persistedDrafts?: Record<string, string>
): FileTreeNode[] {
  const key = projectIdOrKey || "draft";
  const defaults = getDefaultDraftFiles(key, fallbackChip);
  for (const item of defaults) {
    if (persistedDrafts && Object.prototype.hasOwnProperty.call(persistedDrafts, item.path)) {
      VIRTUAL_FILES.set(item.path, persistedDrafts[item.path]);
    } else if (!VIRTUAL_FILES.has(item.path)) {
      VIRTUAL_FILES.set(item.path, item.content);
    }
  }

  return [
    {
      name: "Core",
      path: `draft://${key}/Core`,
      relPath: "Core",
      isDir: true,
      children: [
        {
          name: "Src",
          path: `draft://${key}/Core/Src`,
          relPath: "Core/Src",
          isDir: true,
          children: [
            {
              name: "main.c",
              path: `draft://${key}/Core/Src/main.c`,
              relPath: "Core/Src/main.c",
              isDir: false,
            },
            {
              name: "uart_proto.c",
              path: `draft://${key}/Core/Src/uart_proto.c`,
              relPath: "Core/Src/uart_proto.c",
              isDir: false,
            },
          ],
        },
      ],
    },
    {
      name: "CMakeLists.txt",
      path: `draft://${key}/CMakeLists.txt`,
      relPath: "CMakeLists.txt",
      isDir: false,
    },
  ];
}

export async function nativeLoadProjectTree(
  rootPath: string,
  fallbackChip = "MCU",
  draftKey = "default",
  persistedDrafts?: Record<string, string>
): Promise<ProjectTreeLoadResult> {
  const cleanRoot = rootPath.trim();
  if (isTauriRuntime() && cleanRoot) {
    const exists = await nativePathExistsDir(cleanRoot);
    if (exists) {
      const real = await tauriInvoke<FileTreeNode[]>("list_project_tree", {
        rootPath: cleanRoot,
      });
      return { nodes: real, isDraft: false };
    }
    return {
      nodes: buildDraftTree(draftKey, fallbackChip, persistedDrafts),
      isDraft: true,
      reason: `原工程目录「${cleanRoot}」在磁盘上不存在，当前以已持久化草稿模式打开。`,
    };
  }

  return {
    nodes: buildDraftTree(draftKey, fallbackChip, persistedDrafts),
    isDraft: true,
    reason: cleanRoot
      ? "当前为浏览器预览模式，使用草稿视图。"
      : "新建工程尚未选择落地文件夹，当前草稿已自动保存在本地数据库中。",
  };
}

export async function nativeReadProjectFile(
  path: string,
  persistedDrafts?: Record<string, string>
): Promise<string> {
  if (isDraftVirtualPath(path)) {
    if (persistedDrafts && Object.prototype.hasOwnProperty.call(persistedDrafts, path)) {
      VIRTUAL_FILES.set(path, persistedDrafts[path]);
      return persistedDrafts[path];
    }
    return VIRTUAL_FILES.get(path) ?? "";
  }
  if (isTauriRuntime()) {
    return tauriInvoke<string>("read_project_file", { path });
  }
  return VIRTUAL_FILES.get(path) ?? "";
}

export async function nativeWriteProjectFile(path: string, content: string): Promise<void> {
  if (isDraftVirtualPath(path)) {
    VIRTUAL_FILES.set(path, content);
    return;
  }
  if (isTauriRuntime()) {
    await tauriInvoke("write_project_file", { path, content });
    return;
  }
  VIRTUAL_FILES.set(path, content);
}

// ---------- 4. 大模型 Rust 后端直连通路（测试连接 + SSE 流式输出） ----------
export interface NativeLlmTestResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  message: string;
}

export interface NativeLlmChatResult {
  content: string;
  tokensUsed: number;
  status: number;
  latencyMs: number;
  streamed: boolean;
}

export async function nativeLlmTestConnection(params: {
  providerId: string;
  baseUrl: string;
  model: string;
  apiFormat: string;
  preset: string;
  overrideKey?: string;
}): Promise<NativeLlmTestResult> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message: "模型连接测试已统一改走 Rust 后端代理，请在桌面版 EmbeddedMentor.exe 中运行测试。",
    };
  }
  return tauriInvoke<NativeLlmTestResult>("llm_test_connection", {
    providerId: params.providerId,
    baseUrl: params.baseUrl,
    model: params.model,
    apiFormat: params.apiFormat,
    preset: params.preset,
    overrideKey: params.overrideKey?.trim() || null,
  });
}

export async function nativeLlmChatStream(
  params: {
    providerId: string;
    baseUrl: string;
    model: string;
    apiFormat: string;
    preset: string;
    systemPrompt: string;
    userPrompt: string;
  },
  onDelta?: (delta: string) => void
): Promise<NativeLlmChatResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      "模型对话已统一改走 Rust 后端通路，请在桌面版 EmbeddedMentor.exe 中调用真实大模型。"
    );
  }
  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<{ requestId: string; delta: string }>(
    "llm-stream-chunk",
    (event) => {
      if (event.payload?.requestId === requestId && event.payload.delta && onDelta) {
        onDelta(event.payload.delta);
      }
    }
  );

  try {
    return await tauriInvoke<NativeLlmChatResult>("llm_chat_stream", {
      requestId,
      providerId: params.providerId,
      baseUrl: params.baseUrl,
      model: params.model,
      apiFormat: params.apiFormat,
      preset: params.preset,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
    });
  } finally {
    unlisten();
  }
}

// ---------- 5. 异步流式本地命令执行（编译 / 烧录 + 超时 + 取消） ----------
export interface CommandExecResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
}

export async function nativeRunCommand(
  cwd: string,
  command: string,
  options?: {
    timeoutSecs?: number;
    onOutput?: (stream: "stdout" | "stderr", chunk: string) => void;
  }
): Promise<CommandExecResult> {
  if (isTauriRuntime()) {
    const runId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const { listen } = await import("@tauri-apps/api/event");
    const unlisten = await listen<{
      runId: string;
      stream: "stdout" | "stderr";
      chunk: string;
    }>("hw-cmd-output", (ev) => {
      if (ev.payload?.runId === runId && ev.payload.chunk && options?.onOutput) {
        options.onOutput(ev.payload.stream, ev.payload.chunk);
      }
    });
    try {
      return await tauriInvoke<CommandExecResult>("run_hardware_command", {
        runId,
        cwd,
        command,
        timeoutSecs: options?.timeoutSecs ?? 120,
      });
    } finally {
      unlisten();
    }
  }
  const start = performance.now();
  const mockOut = `[浏览器预览模拟执行]\n> cwd: ${cwd}\n> cmd: ${command}\n[OK] Build succeeded (0 errors, 0 warnings)`;
  options?.onOutput?.("stdout", mockOut);
  await new Promise((r) => setTimeout(r, 250));
  return {
    success: true,
    exitCode: 0,
    stdout: mockOut,
    stderr: "",
    durationMs: Math.round(performance.now() - start),
    timedOut: false,
    cancelled: false,
  };
}

export async function nativeCancelCommand(): Promise<boolean> {
  if (isTauriRuntime()) {
    return tauriInvoke<boolean>("cancel_hardware_command");
  }
  return false;
}

// ---------- 6. 真实串口监视器 ----------
export interface SerialPortInfo {
  name: string;
  label: string;
}

export async function nativeListSerialPorts(): Promise<SerialPortInfo[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<SerialPortInfo[]>("list_serial_ports");
  }
  return [];
}

export async function nativeSerialOpen(port: string, baudRate: number): Promise<void> {
  if (!port.trim()) {
    throw new Error("请先选择有效的串口号");
  }
  if (isTauriRuntime()) {
    await tauriInvoke("serial_open", { port, baudRate });
  }
}

export async function nativeSerialSend(data: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("serial_send", { data });
  }
}

export async function nativeSerialClose(): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("serial_close");
  }
}

export async function nativeSerialSaveLog(
  projectName: string,
  content: string
): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("serial_save_log", { projectName, content });
  }
  const res = await nativeExportTextFile(
    `${projectName || "serial"}.log`,
    content,
    "日志文件 (*.log)|*.log"
  );
  return res.path ?? `${projectName || "serial"}.log`;
}

export async function nativeListenSerial(
  onData: (chunk: string) => void,
  onError: (err: string) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const { listen } = await import("@tauri-apps/api/event");
  const un1 = await listen<string>("serial-data", (e) => onData(e.payload));
  const un2 = await listen<string>("serial-error", (e) => onError(e.payload));
  return () => {
    un1();
    un2();
  };
}

// ---------- 7. SQLite 持久化 ----------
const LOCAL_STATE_KEY = "embedded_mentor_state_v23";

export async function nativeSaveAppState(jsonState: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("save_app_state", { jsonState });
    return;
  }
  try {
    localStorage.setItem(LOCAL_STATE_KEY, jsonState);
  } catch {
    // ignore
  }
}

export async function nativeLoadAppState(): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("load_app_state");
  }
  try {
    return localStorage.getItem(LOCAL_STATE_KEY);
  } catch {
    return null;
  }
}

export async function nativeClearAppState(): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("clear_app_state");
  }
  try {
    localStorage.removeItem(LOCAL_STATE_KEY);
    localStorage.removeItem("embedded_mentor_state_v1");
  } catch {
    // ignore
  }
}
