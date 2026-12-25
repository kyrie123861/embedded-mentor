import { useEffect } from "react";
import {
  Activity,
  BookOpen,
  Cpu,
  FolderKanban,
  GitFork,
  LayoutDashboard,
  MessageSquareCode,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import type { PageId } from "@/types/models";

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "驾驶舱", icon: LayoutDashboard },
  { id: "workbench", label: "项目工作台", icon: FolderKanban },
  { id: "experts", label: "专家对话", icon: MessageSquareCode },
  { id: "bug-graph", label: "Bug 图谱", icon: GitFork },
  { id: "capability", label: "能力画像与攻坚", icon: Activity },
  { id: "knowledge", label: "嵌入式知识库", icon: BookOpen },
  { id: "inventory", label: "器件仓与推荐", icon: Cpu },
  { id: "settings", label: "设置", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setCommandOpen = useAppStore((s) => s.setCommandOpen);
  const openProjectWizard = useAppStore((s) => s.openProjectWizard);
  const hardwareStatus = useAppStore((s) => s.hardwareStatus);
  const providers = useAppStore((s) => s.providers);
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);

  const primaryProvider = providers.find((p) => p.isPrimary) ?? providers[0];
  const activeProject = projects.find((p) => p.id === activeProjectId);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const resolved =
        theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : theme;
      root.setAttribute("data-theme", resolved);
    };
    apply();
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setCommandOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* 左侧导航 */}
      <aside className="flex h-full w-[236px] shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex h-[52px] items-center justify-between border-b border-[var(--border-default)] px-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-2.5 w-2.5 bg-[var(--accent)]" />
            <span className="text-[15px] font-semibold tracking-tight">嵌入式陪跑导师</span>
          </div>
          <span className="font-mono-data text-[13px] text-[var(--text-muted)]">v2.0</span>
        </div>

        {/* 当前工程 + 永久新建入口 */}
        <div className="border-b border-[var(--border-default)] px-4 py-3.5">
          <div className="text-[13px] text-[var(--text-muted)]">当前工程</div>
          <div className="mt-1 truncate text-[14px] font-medium text-[var(--text-primary)]">
            {activeProject ? activeProject.name : "尚未创建工程"}
          </div>
          {activeProject && (
            <div className="mt-0.5 truncate font-mono-data text-[13px] text-[var(--text-secondary)]">
              {activeProject.profile.chip.split(" ")[0]}
            </div>
          )}
          <button
            onClick={() => openProjectWizard("folder")}
            className="btn-secondary mt-3 w-full !py-1.5"
          >
            <Plus className="h-4 w-4" />
            <span>新建 / 导入工程</span>
          </button>
        </div>

        {/* 导航菜单 */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-xs)] px-3 py-2.5 text-left text-[14px] transition-colors ${
                  active
                    ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* 底部模型状态 */}
        <div className="border-t border-[var(--border-default)] px-4 py-3.5 text-[13px]">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">模型状态</span>
            <span
              className="font-mono-data"
              style={{
                color: primaryProvider?.hasKey ? "var(--status-pass)" : "var(--text-muted)",
              }}
            >
              {primaryProvider?.hasKey ? "已配置" : "未配置"}
            </span>
          </div>
          <div className="mt-0.5 truncate font-mono-data text-[13px] text-[var(--text-secondary)]">
            {primaryProvider?.hasKey ? primaryProvider.name : "前往设置填写密钥"}
          </div>
        </div>
      </aside>

      {/* 右侧主列 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-6">
          <button
            onClick={() => setCommandOpen(true)}
            className="flex w-80 cursor-pointer items-center justify-between rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] text-[var(--text-muted)] hover:border-[var(--border-strong)]"
          >
            <span className="flex items-center gap-2">
              <Search className="h-4 w-4" />
              <span>搜索页面、工程或 Bug...</span>
            </span>
            <kbd className="font-mono-data text-[13px] text-[var(--text-secondary)]">Ctrl+K</kbd>
          </button>

          <div className="flex items-center gap-4 text-[13px]">
            <div className="flex items-center gap-2 font-mono-data text-[var(--text-secondary)]">
              {hardwareStatus.serialConnected ? (
                <Wifi className="h-4 w-4 text-[var(--status-pass)]" />
              ) : (
                <WifiOff className="h-4 w-4 text-[var(--text-muted)]" />
              )}
              <span>
                {hardwareStatus.serialPort} · {hardwareStatus.baudRate}
              </span>
            </div>

            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title="切换浅色/深色主题"
              className="btn-secondary !px-2.5 !py-1.5"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="blueprint-grid flex-1 overflow-y-auto px-8 py-6">{children}</main>
      </div>
    </div>
  );
}
