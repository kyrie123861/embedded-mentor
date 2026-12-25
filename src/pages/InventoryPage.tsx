import { useMemo, useState } from "react";
import { Cpu, Plus, Rocket, Trash2, Upload } from "lucide-react";
import { generateProjectRecommendations } from "@/lib/recommender";
import { useAppStore } from "@/store/useAppStore";
import type { DeviceItem, RecommendedProject } from "@/types/models";

export function InventoryPage() {
  const devices = useAppStore((s) => s.devices);
  const addDevice = useAppStore((s) => s.addDevice);
  const removeDevice = useAppStore((s) => s.removeDevice);
  const importDevicesBulk = useAppStore((s) => s.importDevicesBulk);
  const capabilitySnapshots = useAppStore((s) => s.capabilitySnapshots);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const adoptRecommendedProject = useAppStore((s) => s.adoptRecommendedProject);

  const [selectedTier, setSelectedTier] = useState<RecommendedProject["tier"]>("练手");
  const [model, setModel] = useState("");
  const [category, setCategory] = useState<DeviceItem["category"]>("传感器");
  const [quantity, setQuantity] = useState(1);
  const [interfaceType, setInterfaceType] = useState("I2C");
  const [voltageLevel, setVoltageLevel] = useState("3.3V");
  const [driverStatus, setDriverStatus] = useState<DeviceItem["driverStatus"]>("未驱动");
  const [bomText, setBomText] = useState("");
  const [showBom, setShowBom] = useState(false);

  const latestDims =
    capabilitySnapshots[capabilitySnapshots.length - 1]?.dimensions ?? [];

  const recommendations = useMemo(
    () => generateProjectRecommendations(devices, latestDims, knowledgeNodes),
    [devices, latestDims, knowledgeNodes]
  );

  const activeRec =
    recommendations.find((r) => r.tier === selectedTier) ?? recommendations[0];

  const handleAdd = () => {
    if (!model.trim()) return;
    addDevice({
      model: model.trim(),
      category,
      quantity: Math.max(1, quantity),
      interfaceType: interfaceType.trim() || "GPIO",
      voltageLevel: voltageLevel.trim() || "3.3V",
      driverStatus,
      notes: "",
    });
    setModel("");
  };

  const handleImportBom = () => {
    const lines = bomText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: Array<Omit<DeviceItem, "id">> = [];
    for (const line of lines) {
      const [m, q, iface, volt] = line.split(/[,，\t]+/).map((s) => s.trim());
      if (!m) continue;
      parsed.push({
        model: m,
        category: "传感器",
        quantity: Number(q) > 0 ? Number(q) : 1,
        interfaceType: iface || "GPIO",
        voltageLevel: volt || "3.3V",
        driverStatus: "未驱动",
        notes: "BOM 导入",
      });
    }
    if (parsed.length > 0) {
      importDevicesBulk(parsed);
      setBomText("");
      setShowBom(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      {/* 标题栏 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <h1 className="page-title m-0">器件仓与项目推荐</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            结合当前 {devices.length} 种器件库存与薄弱点推荐陪跑项目
          </p>
        </div>
        <button onClick={() => setShowBom(!showBom)} className="btn-secondary">
          <Upload className="h-4 w-4" />
          <span>BOM 批量导入</span>
        </button>
      </div>

      {/* BOM 导入 */}
      {showBom && (
        <section className="blueprint-card space-y-3 p-5">
          <h2 className="section-title m-0">CSV 批量导入（格式：型号, 数量, 接口, 电平）</h2>
          <textarea
            rows={3}
            value={bomText}
            onChange={(e) => setBomText(e.target.value)}
            placeholder="OLED 0.96寸 SSD1306, 2, I2C, 3.3V&#10;HC-SR04 超声波测距, 1, GPIO, 5V"
            className="font-mono-data w-full rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[13px]"
          />
          <div className="flex justify-end">
            <button onClick={handleImportBom} className="btn-secondary">
              解析并入库
            </button>
          </div>
        </section>
      )}

      {/* 主视觉区块：三档推荐（无器件时显示积累中空态，禁止假数据） */}
      {activeRec ? (
        <section className="blueprint-card space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
            <h2 className="section-title m-0">推荐陪跑项目</h2>
            <div className="flex gap-2">
              {recommendations.map((rec) => (
                <button
                  key={rec.tier}
                  onClick={() => setSelectedTier(rec.tier)}
                  className={
                    selectedTier === rec.tier
                      ? "btn-secondary !border-[var(--accent)] !text-[var(--accent)]"
                      : "btn-ghost"
                  }
                >
                  {rec.tier}档
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h3 className="text-[19px] font-semibold text-[var(--text-primary)]">
                {activeRec.title}
              </h3>
              <span className="font-mono-data text-[13px] text-[var(--text-secondary)]">
                预计 {activeRec.estimatedDays} 天 · 补齐花费 ¥{activeRec.estimatedCostCny}
              </span>
            </div>

            <p className="text-[14px] text-[var(--text-secondary)]">{activeRec.goal}</p>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-subtle)] pt-4 md:grid-cols-2 text-[14px]">
              <div>
                <div className="text-[13px] text-[var(--text-muted)]">重点锻炼能力</div>
                <p className="mt-1 text-[var(--text-primary)]">
                  {activeRec.skillsTrained.join(" · ")}
                </p>
              </div>
              <div>
                <div className="text-[13px] text-[var(--text-muted)]">还缺器件</div>
                <p className="mt-1 text-[var(--text-primary)]">
                  {activeRec.missingDevices.length > 0
                    ? activeRec.missingDevices.join("、")
                    : "现有器件已齐备（零额外花费）"}
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <div className="text-[13px] text-[var(--text-muted)]">里程碑草案</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] text-[var(--text-secondary)]">
                {activeRec.milestones.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => adoptRecommendedProject(activeRec)}
                className="btn-primary"
              >
                <Rocket className="h-4 w-4" />
                <span>一键采纳并生成陪跑项目</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="blueprint-card flex flex-col items-start gap-3 p-8">
          <Cpu className="h-6 w-6 text-[var(--accent)]" />
          <h2 className="section-title m-0">录入你手头的器件，我来推荐适合的项目</h2>
          <p className="max-w-xl text-[14px] text-[var(--text-secondary)]">
            在下方录入你的开发板与传感器（或批量导入 BOM），系统将结合库存与能力画像为你生成练手、进阶、挑战三档实战项目。
          </p>
        </section>
      )}

      {/* 器件库存表 */}
      <section className="blueprint-card space-y-4 p-5">
        <h2 className="section-title m-0 border-b border-[var(--border-default)] pb-3">
          结构化器件库存（{devices.length} 项）
        </h2>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-7">
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="器件型号"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DeviceItem["category"])}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          >
            <option>MCU/主控</option>
            <option>传感器</option>
            <option>驱动/执行器</option>
            <option>通信模块</option>
            <option>电源/工具</option>
          </select>
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="font-mono-data rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          />
          <input
            value={interfaceType}
            onChange={(e) => setInterfaceType(e.target.value)}
            placeholder="接口"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          />
          <input
            value={voltageLevel}
            onChange={(e) => setVoltageLevel(e.target.value)}
            placeholder="电平"
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          />
          <select
            value={driverStatus}
            onChange={(e) => setDriverStatus(e.target.value as DeviceItem["driverStatus"])}
            className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[13px]"
          >
            <option>未驱动</option>
            <option>调试中</option>
            <option>已跑通</option>
          </select>
          <button onClick={handleAdd} className="btn-secondary">
            <Plus className="h-4 w-4" />
            <span>录入</span>
          </button>
        </div>

        {devices.length === 0 ? (
          <div className="py-8 text-[14px] text-[var(--text-secondary)]">
            器件仓为空。在上方输入你的开发板/传感器型号点击「录入」，或点击右上角「BOM 批量导入」。
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-[13px] text-[var(--text-muted)]">
                <th className="py-2.5 pr-3 font-medium">型号</th>
                <th className="py-2.5 pr-3 font-medium">类别</th>
                <th className="py-2.5 pr-3 font-medium">数量</th>
                <th className="py-2.5 pr-3 font-medium">接口</th>
                <th className="py-2.5 pr-3 font-medium">电平</th>
                <th className="py-2.5 pr-3 font-medium">状态</th>
                <th className="py-2.5 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {devices.map((d) => (
                <tr key={d.id}>
                  <td className="py-3 pr-3 font-medium">{d.model}</td>
                  <td className="py-3 pr-3 text-[var(--text-secondary)]">{d.category}</td>
                  <td className="font-mono-data py-3 pr-3 text-[13px]">×{d.quantity}</td>
                  <td className="font-mono-data py-3 pr-3 text-[13px] text-[var(--text-secondary)]">
                    {d.interfaceType}
                  </td>
                  <td className="font-mono-data py-3 pr-3 text-[13px]">{d.voltageLevel}</td>
                  <td className="font-mono-data py-3 pr-3 text-[13px]">
                    <span
                      style={{
                        color:
                          d.driverStatus === "已跑通"
                            ? "var(--status-pass)"
                            : d.driverStatus === "调试中"
                            ? "var(--status-warn)"
                            : "var(--text-muted)",
                      }}
                    >
                      {d.driverStatus}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => removeDevice(d.id)}
                      title="移除"
                      className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--status-fail)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </div>
  );
}
