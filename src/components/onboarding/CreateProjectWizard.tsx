import { useEffect, useState } from "react";
import { FolderOpen, Plus, Trash2, X } from "lucide-react";
import {
  isTauriRuntime,
  nativeDetectProject,
  nativeInitProjectWorkspace,
  nativePathExistsDir,
  nativePickProjectFolder,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";
import type { DeviceItem, Project, ProjectType } from "@/types/models";

export function CreateProjectWizard() {
  const open = useAppStore((s) => s.wizardOpen);
  const wizardInitialMode = useAppStore((s) => s.wizardInitialMode);
  const closeProjectWizard = useAppStore((s) => s.closeProjectWizard);
  const createUserProject = useAppStore((s) => s.createUserProject);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<"manual" | "folder">(wizardInitialMode);
  const [folderPath, setFolderPath] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectGoal, setProjectGoal] = useState("");
  const [chipName, setChipName] = useState("");
  const [projectType, setProjectType] = useState<ProjectType>("cmake");
  const [buildCmd, setBuildCmd] = useState("");
  const [flashCmd, setFlashCmd] = useState("");
  const [serialPort, setSerialPort] = useState("");
  const [baudRate, setBaudRate] = useState(115200);
  const [detectedSummary, setDetectedSummary] = useState("");
  const [detectedPeripherals, setDetectedPeripherals] = useState<string[]>([]);
  const [detectedFiles, setDetectedFiles] = useState<string[]>([]);
  const [detectedKeyParams, setDetectedKeyParams] = useState<Project["profile"]["keyParams"]>(undefined);
  const [detectedSourceSamples, setDetectedSourceSamples] = useState<Project["profile"]["sourceSamples"]>(undefined);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [generateTemplate, setGenerateTemplate] = useState(true);

  const [draftDevices, setDraftDevices] = useState<Array<Omit<DeviceItem, "id">>>([]);
  const [devModel, setDevModel] = useState("");
  const [devIface, setDevIface] = useState("UART / I2C");
  const [devVolt, setDevVolt] = useState("3.3V");

  useEffect(() => {
    if (open) {
      setMode(wizardInitialMode);
      setStep(1);
      setCreateError("");
      setGenerateTemplate(true);
    }
  }, [open, wizardInitialMode]);

  if (!open) return null;

  const runDetect = async (targetPath: string) => {
    const clean = targetPath.trim();
    if (!clean) {
      setCreateError("请先选择或填写本地工程目录路径");
      return;
    }
    setCreateError("");
    setDetectedSummary("");
    try {
      const res = await nativeDetectProject(clean);
      setProjectName(res.suggestedName);
      setChipName(res.profile.chip);
      setProjectType(res.projectType);
      setBuildCmd(res.profile.buildCmd);
      setFlashCmd(res.profile.flashCmd);
      setSerialPort(res.profile.serialPort);
      setBaudRate(res.profile.baudRate);
      setDetectedSummary(res.profile.structureSummary);
      setDetectedPeripherals(res.profile.peripherals ?? []);
      setDetectedFiles(res.profile.detectedFiles ?? []);
      setDetectedKeyParams(res.profile.keyParams);
      setDetectedSourceSamples(res.profile.sourceSamples);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickFolder = async (autoDetect: boolean) => {
    setCreateError("");
    try {
      const picked = await nativePickProjectFolder();
      if (picked) {
        setFolderPath(picked);
        if (autoDetect) {
          await runDetect(picked);
        } else if (!projectName.trim()) {
          const folderName = picked.split(/[\\/]/).filter(Boolean).pop() || "";
          if (folderName) setProjectName(folderName);
        }
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddDraftDevice = () => {
    if (!devModel.trim()) return;
    setDraftDevices((s) => [
      ...s,
      {
        model: devModel.trim(),
        category: "MCU/主控",
        quantity: 1,
        interfaceType: devIface.trim() || "GPIO",
        voltageLevel: devVolt.trim() || "3.3V",
        driverStatus: "未驱动",
        notes: "",
      },
    ]);
    setDevModel("");
  };

  const handleFinish = async () => {
    setCreateError("");
    const now = new Date().toISOString();
    const cleanName = projectName.trim() || `${chipName.trim() || "硬件"}项目`;
    const cleanChip = chipName.trim() || "通用 MCU";
    let finalPath = folderPath.trim();

    if (mode === "folder") {
      if (!finalPath) {
        setCreateError("导入已有工程时必须填写或选择真实的本地工程目录，不能留空。");
        return;
      }
      if (isTauriRuntime()) {
        setCreating(true);
        try {
          const exists = await nativePathExistsDir(finalPath);
          if (!exists) {
            setCreateError(
              `导入失败：目录「${finalPath}」不存在或不是有效文件夹。导入模式不会自动创建目录，请核对路径或重新选择。`
            );
            return;
          }
        } catch (err) {
          setCreateError(err instanceof Error ? err.message : String(err));
          return;
        } finally {
          setCreating(false);
        }
      }
    } else if (finalPath && isTauriRuntime()) {
      setCreating(true);
      try {
        // 仅手动新建模式在用户选定目录后执行初始化落盘（绝不覆盖已有文件）
        finalPath = await nativeInitProjectWorkspace(
          finalPath,
          cleanName,
          cleanChip,
          projectType
        );
      } catch (err) {
        setCreateError(err instanceof Error ? err.message : String(err));
        return;
      } finally {
        setCreating(false);
      }
    }

    const newProj: Project = {
      id: `proj-${Date.now()}`,
      name: cleanName,
      goal:
        projectGoal.trim() ||
        `基于 ${cleanChip} 完成代码开发、串口验证与故障沉淀`,
      // 留空明确代表「未落盘草稿」，严禁编造虚假的本地磁盘路径
      path: finalPath,
      projectType,
      profile: {
        chip: cleanChip,
        buildCmd: buildCmd.trim(),
        flashCmd: flashCmd.trim(),
        serialPort: serialPort.trim(),
        baudRate: baudRate || 115200,
        peripherals: detectedPeripherals,
        structureSummary:
          detectedSummary ||
          (finalPath
            ? `已落盘的 ${projectType.toUpperCase()} 工程（${finalPath}）`
            : `未落盘草稿（${projectType.toUpperCase()}），可在编辑器中随时绑定目录落盘`),
        detectedFiles,
        keyParams: detectedKeyParams,
        sourceSamples: detectedSourceSamples,
      },
      currentStep: "decompose",
      createdAt: now,
      updatedAt: now,
    };

    createUserProject(newProj, {
      initialDevices: draftDevices,
      skipTemplate: !generateTemplate,
    });
    setActivePage("workbench");
    setFolderPath("");
    setProjectName("");
    setProjectGoal("");
    setChipName("");
    setBuildCmd("");
    setFlashCmd("");
    setSerialPort("");
    setDetectedSummary("");
    setDetectedPeripherals([]);
    setDetectedFiles([]);
    setDraftDevices([]);
  };

  // 导入已有工程模式：目录必填，不能通过只填项目名绕过；手动新建模式：项目名必填
  const canProceed =
    mode === "folder" ? Boolean(folderPath.trim()) : Boolean(projectName.trim());

  const handleNextStep = async () => {
    setCreateError("");
    if (mode === "folder") {
      const clean = folderPath.trim();
      if (!clean) {
        setCreateError("导入已有工程时必须选择或填写本地工程目录");
        return;
      }
      if (isTauriRuntime()) {
        setCreating(true);
        try {
          const exists = await nativePathExistsDir(clean);
          if (!exists) {
            setCreateError(
              `导入失败：目录「${clean}」不存在。请检查路径是否正确，系统不会在导入模式下自动创建目录。`
            );
            return;
          }
        } catch (err) {
          setCreateError(err instanceof Error ? err.message : String(err));
          return;
        } finally {
          setCreating(false);
        }
      }
    }
    setStep(2);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={closeProjectWizard}
    >
      <div
        className="w-full max-w-2xl rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-4">
          <div>
            <h2 className="section-title m-0">
              {mode === "folder" ? "导入已有硬件工程" : "新建硬件项目"}
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              步骤 {step} / 2 · {step === 1 ? "工程目录落盘与基本信息" : "录入首批器件（可跳过）"}
            </p>
          </div>
          <button onClick={closeProjectWizard} className="btn-ghost !p-1.5" aria-label="关闭">
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <div className="flex gap-2">
              <button
                onClick={() => setMode("folder")}
                className={
                  mode === "folder"
                    ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                    : "btn-ghost"
                }
              >
                选择本地工程自动识别
              </button>
              <button
                onClick={() => setMode("manual")}
                className={
                  mode === "manual"
                    ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                    : "btn-ghost"
                }
              >
                手动新建项目
              </button>
            </div>

            {mode === "folder" ? (
              <div className="space-y-2">
                <label className="text-[13px] text-[var(--text-secondary)]">
                  本地工程根目录 *
                </label>
                <div className="flex gap-2">
                  <input
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    placeholder="选择或粘贴真实本地工程文件夹路径"
                    className="font-mono-data min-w-0 flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                  />
                  {isTauriRuntime() && (
                    <button onClick={() => void handlePickFolder(true)} className="btn-secondary shrink-0">
                      <FolderOpen className="h-4 w-4" />
                      <span>选文件夹</span>
                    </button>
                  )}
                  <button onClick={() => void runDetect(folderPath)} className="btn-secondary shrink-0">
                    识别工程
                  </button>
                </div>
                {detectedSummary && (
                  <p className="m-0 text-[13px] text-[var(--status-pass)]">{detectedSummary}</p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-[13px] text-[var(--text-secondary)]">
                  工程落地文件夹（推荐选择真实目录；留空则以「未落盘草稿」创建）
                </label>
                <div className="flex gap-2">
                  <input
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    placeholder="点击右侧选择文件夹，将在磁盘创建真实源码并支持 Ctrl+S 保存"
                    className="font-mono-data min-w-0 flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                  />
                  {isTauriRuntime() && (
                    <button onClick={() => void handlePickFolder(false)} className="btn-secondary shrink-0">
                      <FolderOpen className="h-4 w-4" />
                      <span>选择落地目录</span>
                    </button>
                  )}
                </div>
                {!folderPath.trim() && (
                  <p className="m-0 text-[12.5px] text-[var(--status-warn)]">
                    提示：未选目录时将创建内存草稿（界面会标注「未落盘」），后续可随时一键「绑定目录落盘」或「另存为」。
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[13px] text-[var(--text-secondary)]">项目名称 *</label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="例如：STM32 电机驱动板 / ESP32 传感节点"
                  className="mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                />
              </div>
              <div>
                <label className="text-[13px] text-[var(--text-secondary)]">目标芯片 / 主控</label>
                <input
                  value={chipName}
                  onChange={(e) => setChipName(e.target.value)}
                  placeholder="例如：STM32F407 / ESP32-S3"
                  className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>
              <div>
                <label className="text-[13px] text-[var(--text-secondary)]">工程类型</label>
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ProjectType)}
                  className="mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                >
                  <option value="cmake">CMake</option>
                  <option value="keil">Keil MDK</option>
                  <option value="stm32cubeide">STM32CubeIDE</option>
                  <option value="platformio">PlatformIO</option>
                  <option value="esp-idf">ESP-IDF</option>
                  <option value="arduino">Arduino</option>
                  <option value="ros2">ROS 2</option>
                  <option value="generic">通用工程</option>
                </select>
              </div>
              <div>
                <label className="text-[13px] text-[var(--text-secondary)]">串口号</label>
                <input
                  value={serialPort}
                  onChange={(e) => setSerialPort(e.target.value)}
                  placeholder="留空自动检测（如 COM4 / /dev/ttyUSB0）"
                  className="font-mono-data mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[13px] text-[var(--text-secondary)]">项目目标</label>
                <input
                  value={projectGoal}
                  onChange={(e) => setProjectGoal(e.target.value)}
                  placeholder="一句话描述你要完成的核心功能..."
                  className="mt-1.5 w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={generateTemplate}
                    onChange={(e) => setGenerateTemplate(e.target.checked)}
                  />
                  <span>
                    生成初始里程碑与任务「模板建议」（取消勾选则跳过模板，完全按自己的节奏手动规划）
                  </span>
                </label>
              </div>
            </div>

            {createError && (
              <div className="rounded-[var(--radius-xs)] border border-[var(--status-fail)] bg-[var(--status-fail-soft)] px-3 py-2 text-[13px] text-[var(--status-fail)]">
                {createError}
              </div>
            )}

            <div className="flex justify-end gap-3 border-t border-[var(--border-default)] pt-4">
              <button onClick={closeProjectWizard} className="btn-ghost">
                取消
              </button>
              <button
                disabled={!canProceed || creating}
                onClick={() => void handleNextStep()}
                className="btn-primary"
              >
                {creating ? "校验目录中..." : "下一步：录入器件"}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5 space-y-4">
            <p className="text-[14px] text-[var(--text-secondary)]">
              可选：录入该项目用到的开发板或传感器，跳过也可随时在「器件仓库」补充。
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                value={devModel}
                onChange={(e) => setDevModel(e.target.value)}
                placeholder="器件型号（如 STM32F407 / BMP280）"
                className="min-w-[180px] flex-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px]"
              />
              <input
                value={devIface}
                onChange={(e) => setDevIface(e.target.value)}
                placeholder="接口"
                className="w-28 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
              />
              <input
                value={devVolt}
                onChange={(e) => setDevVolt(e.target.value)}
                placeholder="电平"
                className="w-20 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px]"
              />
              <button onClick={handleAddDraftDevice} className="btn-secondary">
                <Plus className="h-4 w-4" />
                <span>添加</span>
              </button>
            </div>

            {draftDevices.length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-default)] text-[14px]">
                {draftDevices.map((d, idx) => (
                  <div key={idx} className="flex items-center justify-between py-2.5">
                    <span>
                      {d.model} ·{" "}
                      <span className="font-mono-data text-[13px] text-[var(--text-secondary)]">
                        {d.interfaceType} / {d.voltageLevel}
                      </span>
                    </span>
                    <button
                      onClick={() => setDraftDevices((s) => s.filter((_, i) => i !== idx))}
                      className="btn-ghost !p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {createError && (
              <div className="rounded-[var(--radius-xs)] border border-[var(--status-fail)] bg-[var(--status-fail-soft)] px-3 py-2 text-[13px] text-[var(--status-fail)]">
                {createError}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-4">
              <button onClick={() => setStep(1)} className="btn-ghost">
                上一步
              </button>
              <button
                disabled={creating}
                onClick={() => void handleFinish()}
                className="btn-primary"
              >
                {creating
                  ? "正在初始化工程目录..."
                  : draftDevices.length > 0
                  ? "完成并打开工程"
                  : "跳过并打开工程"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
