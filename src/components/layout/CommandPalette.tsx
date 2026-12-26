import { Command } from "cmdk";
import { useAppStore } from "@/store/useAppStore";
import type { PageId } from "@/types/models";

const PAGE_COMMANDS: Array<{ id: PageId; label: string }> = [
  { id: "dashboard", label: "今日驾驶 · 今日计划与项目总览" },
  { id: "workbench", label: "项目陪跑 · 六步陪跑与硬件判定" },
  { id: "experts", label: "专家对话 · 硬件 / 固件 / Linux-ROS / 测试" },
  { id: "exam", label: "嵌入刷题 · 嵌入式知识题库 / 每日一练 / 模拟测验" },
  { id: "capability", label: "能力攻坚 · 能力维度与源码练习" },
  { id: "bug-graph", label: "错题图谱 · 硬件 Bug、刷题错题与高置信盲区" },
  { id: "knowledge", label: "知识文库 · 离线检索与同知识点刷题" },
  { id: "inventory", label: "器件仓库 · BOM 与三档项目推荐" },
  { id: "settings", label: "系统设置 · 模型供应商 / 主题 / 数据导出" },
];

export function CommandPalette() {
  const open = useAppStore((s) => s.commandOpen);
  const setOpen = useAppStore((s) => s.setCommandOpen);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const projects = useAppStore((s) => s.projects);
  const setActiveProject = useAppStore((s) => s.setActiveProject);
  const bugs = useAppStore((s) => s.bugs);
  const regenerateDailyPlan = useAppStore((s) => s.regenerateDailyPlan);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-24"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)]"
        onClick={(e) => e.stopPropagation()}
      >
        <Command className="flex flex-col">
          <div className="flex items-center border-b border-[var(--border-default)] px-4">
            <Command.Input
              autoFocus
              placeholder="输入页面、工程、Bug 或快捷操作..."
              className="h-12 w-full border-none bg-transparent text-[14px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>
          <Command.List className="max-h-96 overflow-y-auto p-3">
            <Command.Empty className="py-8 text-center text-[14px] text-[var(--text-muted)]">
              未找到匹配项
            </Command.Empty>

            <Command.Group heading="页面导航" className="px-2 py-1.5 text-[13px] text-[var(--text-muted)]">
              {PAGE_COMMANDS.map((cmd) => (
                <Command.Item
                  key={cmd.id}
                  value={cmd.label}
                  onSelect={() => {
                    setActivePage(cmd.id);
                    setOpen(false);
                  }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] px-3 py-2 text-[14px] text-[var(--text-primary)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
                >
                  <span>{cmd.label}</span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="切换硬件工程" className="mt-3 px-2 py-1.5 text-[13px] text-[var(--text-muted)]">
              {projects.map((proj) => (
                <Command.Item
                  key={proj.id}
                  value={`${proj.name} ${proj.profile.chip}`}
                  onSelect={() => {
                    setActiveProject(proj.id);
                    setActivePage("workbench");
                    setOpen(false);
                  }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] px-3 py-2 text-[14px] text-[var(--text-primary)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
                >
                  <span className="truncate">{proj.name}</span>
                  <span className="font-mono-data text-[13px] text-[var(--text-muted)]">
                    {proj.projectType}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="最近 Bug" className="mt-3 px-2 py-1.5 text-[13px] text-[var(--text-muted)]">
              {bugs.slice(0, 4).map((b) => (
                <Command.Item
                  key={b.id}
                  value={b.title}
                  onSelect={() => {
                    setActivePage("bug-graph");
                    setOpen(false);
                  }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] px-3 py-2 text-[14px] text-[var(--text-primary)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
                >
                  <span className="truncate">{b.title}</span>
                  <span className="font-mono-data text-[13px] text-[var(--status-fail)]">
                    ×{b.recurrenceCount}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="快捷操作" className="mt-3 px-2 py-1.5 text-[13px] text-[var(--text-muted)]">
              <Command.Item
                value="切换浅色深色主题"
                onSelect={() => {
                  setTheme(theme === "dark" ? "light" : "dark");
                  setOpen(false);
                }}
                className="mt-1 flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] px-3 py-2 text-[14px] text-[var(--text-primary)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
              >
                <span>切换深色 / 浅色主题</span>
              </Command.Item>
              <Command.Item
                value="重新生成今日计划"
                onSelect={() => {
                  regenerateDailyPlan();
                  setActivePage("dashboard");
                  setOpen(false);
                }}
                className="mt-1 flex cursor-pointer items-center justify-between rounded-[var(--radius-xs)] px-3 py-2 text-[14px] text-[var(--text-primary)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
              >
                <span>重算今日计划</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
