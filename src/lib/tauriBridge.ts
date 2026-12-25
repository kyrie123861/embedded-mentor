/**
 * Tauri 2 原生能力桥接层
 * - 桌面端运行：通过 @tauri-apps/api 调用 src-tauri Rust 命令（Windows 凭据管理器、真实目录树/文件读写、实时串口流、子进程构建/烧录、SQLite）
 * - 浏览器预览降级：无缝退化为本地内存/模拟实现，保证纯前端 dev 模式零报错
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

// ---------- 1. 系统凭据管理器 ----------
const SESSION_KEY_STORE = new Map<string, string>();

export function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 8) return "••••••••";
  return `${secret.slice(0, 3)}••••••${secret.slice(-4)}`;
}

export async function nativeSetProviderKey(providerId: string, apiKey: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("set_provider_key", { providerId, apiKey });
    return;
  }
  SESSION_KEY_STORE.set(providerId, apiKey);
}

export async function nativeGetProviderKey(providerId: string): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("get_provider_key", { providerId });
  }
  return SESSION_KEY_STORE.get(providerId) ?? null;
}

export async function nativeDeleteProviderKey(providerId: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("delete_provider_key", { providerId });
    return;
  }
  SESSION_KEY_STORE.delete(providerId);
}

// ---------- 2. 硬件工程自动识别与文件夹选择 ----------
export async function nativePickProjectFolder(): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("pick_project_folder");
  }
  return null;
}

export interface DetectedProjectResult {
  projectType: ProjectType;
  suggestedName: string;
  profile: ProjectProfile;
}

export async function nativeDetectProject(path: string): Promise<DetectedProjectResult> {
  if (isTauriRuntime()) {
    return tauriInvoke<DetectedProjectResult>("detect_hardware_project", { path });
  }
  const lower = path.toLowerCase();
  const folderName = path.split(/[\\/]/).filter(Boolean).pop() || "未命名硬件工程";

  if (lower.includes("keil") || lower.includes("uvproj")) {
    return {
      projectType: "keil",
      suggestedName: folderName,
      profile: {
        chip: "STM32 (Keil MDK)",
        buildCmd: "UV4.exe -b project.uvprojx -o build.log",
        flashCmd: "UV4.exe -f project.uvprojx -o flash.log",
        serialPort: "COM3",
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
        serialPort: "COM5",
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
        serialPort: "/dev/ttyUSB0",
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
        flashCmd: "openocd -f interface/stlink.cfg -f target/stm32f1x.cfg -c \"program build/firmware.elf verify reset exit\"",
        serialPort: "COM4",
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
      serialPort: "COM3",
      baudRate: 115200,
      peripherals: [],
      structureSummary: "已降级为通用工程模式，可在工程档案中补充构建/烧录命令。",
      detectedFiles: [],
    },
  };
}

// ---------- 3. 文件树与源码读写（真 IDE 骨架） ----------
export interface FileTreeNode {
  name: string;
  path: string;
  relPath: string;
  isDir: boolean;
  children?: FileTreeNode[];
}

const VIRTUAL_FILES = new Map<string, string>();

export async function nativeListProjectTree(
  rootPath: string,
  fallbackChip = "MCU"
): Promise<FileTreeNode[]> {
  if (isTauriRuntime()) {
    const real = await tauriInvoke<FileTreeNode[]>("list_project_tree", { rootPath });
    if (real.length > 0) return real;
  }

  // 非桌面端或目录不存在时提供可编辑的内存工程视图，保证完整体验
  const base = rootPath.replace(/[\\/]+$/, "") || "project";
  const mainPath = `${base}\\Core\\Src\\main.c`;
  const protoPath = `${base}\\Core\\Src\\uart_proto.c`;
  const cfgPath = `${base}\\CMakeLists.txt`;

  if (!VIRTUAL_FILES.has(mainPath)) {
    VIRTUAL_FILES.set(
      mainPath,
      `/* ${fallbackChip} 主程序入口（本地目录未找到真实文件时以内存草稿展示） */\n#include <stdint.h>\n#include <stdio.h>\n\nint main(void) {\n    // 初始化时钟与串口\n    printf("[BOOT_OK] %s ready\\r\\n", "${fallbackChip}");\n    while (1) {\n        // 主循环任务\n    }\n}\n`
    );
  }
  if (!VIRTUAL_FILES.has(protoPath)) {
    VIRTUAL_FILES.set(
      protoPath,
      `#include <stdint.h>\n#include <stddef.h>\n\n#define BUF_SIZE 256\nstatic uint8_t rx_buf[BUF_SIZE];\nstatic volatile uint16_t write_pos = 0;\nstatic uint16_t read_pos = 0;\n\nvoid uart_idle_process(void) {\n    uint16_t len = (write_pos >= read_pos)\n        ? (write_pos - read_pos)\n        : (BUF_SIZE - read_pos + write_pos);\n    if (len == 0) return;\n    read_pos = write_pos;\n}\n`
    );
  }
  if (!VIRTUAL_FILES.has(cfgPath)) {
    VIRTUAL_FILES.set(
      cfgPath,
      `cmake_minimum_required(VERSION 3.20)\nproject(embedded_firmware C)\nadd_executable(firmware.elf Core/Src/main.c Core/Src/uart_proto.c)\n`
    );
  }

  return [
    {
      name: "Core",
      path: `${base}\\Core`,
      relPath: "Core",
      isDir: true,
      children: [
        {
          name: "Src",
          path: `${base}\\Core\\Src`,
          relPath: "Core/Src",
          isDir: true,
          children: [
            { name: "main.c", path: mainPath, relPath: "Core/Src/main.c", isDir: false },
            { name: "uart_proto.c", path: protoPath, relPath: "Core/Src/uart_proto.c", isDir: false },
          ],
        },
      ],
    },
    { name: "CMakeLists.txt", path: cfgPath, relPath: "CMakeLists.txt", isDir: false },
  ];
}

export async function nativeReadProjectFile(path: string): Promise<string> {
  if (isTauriRuntime()) {
    try {
      return await tauriInvoke<string>("read_project_file", { path });
    } catch (e) {
      if (VIRTUAL_FILES.has(path)) return VIRTUAL_FILES.get(path) ?? "";
      throw e;
    }
  }
  return VIRTUAL_FILES.get(path) ?? "";
}

export async function nativeWriteProjectFile(path: string, content: string): Promise<void> {
  VIRTUAL_FILES.set(path, content);
  if (isTauriRuntime()) {
    await tauriInvoke("write_project_file", { path, content });
  }
}

// ---------- 4. 本地命令执行（编译 / 烧录） ----------
export interface CommandExecResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export async function nativeRunCommand(
  cwd: string,
  command: string
): Promise<CommandExecResult> {
  if (isTauriRuntime()) {
    return tauriInvoke<CommandExecResult>("run_hardware_command", { cwd, command });
  }
  const start = performance.now();
  await new Promise((r) => setTimeout(r, 350));
  return {
    success: true,
    exitCode: 0,
    stdout: `[浏览器预览模拟执行]\n> cwd: ${cwd}\n> cmd: ${command}\n[OK] Build succeeded (0 errors, 0 warnings)`,
    stderr: "",
    durationMs: Math.round(performance.now() - start),
  };
}

// ---------- 5. 真实串口监视器 ----------
export interface SerialPortInfo {
  name: string;
  label: string;
}

export async function nativeListSerialPorts(): Promise<SerialPortInfo[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<SerialPortInfo[]>("list_serial_ports");
  }
  return [
    { name: "COM4", label: "COM4 (模拟串口)" },
    { name: "COM7", label: "COM7 (USB-TTL 模拟)" },
  ];
}

export async function nativeSerialOpen(port: string, baudRate: number): Promise<void> {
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
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${projectName || "serial"}.log`;
  a.click();
  URL.revokeObjectURL(url);
  return `${projectName || "serial"}.log (已下载)`;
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

// ---------- 6. SQLite 持久化 ----------
export async function nativeSaveAppState(jsonState: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke("save_app_state", { jsonState });
    return;
  }
  try {
    localStorage.setItem("embedded_mentor_state_v1", jsonState);
  } catch {
    // ignore
  }
}

export async function nativeLoadAppState(): Promise<string | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>("load_app_state");
  }
  try {
    return localStorage.getItem("embedded_mentor_state_v1");
  } catch {
    return null;
  }
}
