import { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Cpu,
  FolderKanban,
  GitFork,
  GraduationCap,
  LayoutDashboard,
  MessageSquareCode,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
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

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "companion",
    title: "陪跑",
    items: [
      { id: "dashboard", label: "今日驾驶", icon: LayoutDashboard },
      { id: "workbench", label: "项目陪跑", icon: FolderKanban },
      { id: "experts", label: "专家对话", icon: MessageSquareCode },
    ],
  },
  {
    id: "growth",
    title: "成长",
    items: [
      { id: "exam", label: "嵌入刷题", icon: GraduationCap },
      { id: "capability", label: "能力攻坚", icon: Activity },
      { id: "bug-graph", label: "错题图谱", icon: GitFork },
    ],
  },
  {
    id: "resources",
    title: "资料",
    items: [
      { id: "knowledge", label: "知识文库", icon: BookOpen },
      { id: "inventory", label: "器件仓库", icon: Cpu },
      { id: "settings", label: "系统设置", icon: Settings },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = "em_sidebar_collapsed";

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

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const primaryProvider =
    providers.find((p) => p.isPrimary && p.hasKey) ??
    providers.find((p) => p.hasKey) ??
    providers.find((p) => p.isPrimary) ??
    providers[0];
  const activeProject = projects.find((p) => p.id === activeProjectId);
  const isFullBleedWorkbench = activePage === "workbench" && Boolean(activeProject);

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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setCommandOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* 左侧导航（支持一键收放 / Ctrl+B） */}
      <aside
        className={`flex h-full shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-sidebar)] transition-[width] duration-150 ease-out ${
          sidebarCollapsed ? "w-[56px]" : "w-[224px]"
        }`}
      >
        {/* 顶部品牌栏 */}
        <div
          className={`flex h-[44px] items-center border-b border-[var(--border-default)] ${
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-3.5"
          }`}
        >
          <div className="flex items-center gap-2 overflow-hidden">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--accent)] font-mono-data text-[12px] font-bold text-white"
              title="嵌入式陪跑导师"
            >
              EM
            </span>
            {!sidebarCollapsed && (
              <span className="truncate text-[14px] font-semibold tracking-tight">
                嵌入式陪跑导师
              </span>
            )}
          </div>
          {!sidebarCollapsed && (
            <span className="font-mono-data text-[12px] text-[var(--text-muted)]">v2.4.8</span>
          )}
        </div>

        {/* 当前工程 + 新建入口 */}
        <div className={`border-b border-[var(--border-default)] ${sidebarCollapsed ? "p-2" : "px-3.5 py-3"}`}>
          {!sidebarCollapsed ? (
            <>
              <div className="text-[12px] text-[var(--text-muted)]">当前工程</div>
              <div className="mt-0.5 truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                {activeProject ? activeProject.name : "尚未创建工程"}
              </div>
              {activeProject && (
                <div className="mt-0.5 truncate font-mono-data text-[12px] text-[var(--text-secondary)]">
                  {activeProject.profile.chip.split(" ")[0]}
                </div>
              )}
              <button
                onClick={() => openProjectWizard("folder")}
                className="btn-secondary mt-2.5 w-full !py-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>新建 / 导入工程</span>
              </button>
            </>
          ) : (
            <button
              onClick={() => openProjectWizard("folder")}
              title="新建 / 导入工程"
              className="btn-secondary flex h-9 w-full items-center justify-center !p-0"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* 分组导航菜单：三组九项全四字 */}
        <nav className={`flex-1 overflow-y-auto py-2.5 ${sidebarCollapsed ? "px-1.5" : "px-2.5"}`}>
          {NAV_GROUPS.map((group, groupIdx) => (
            <div
              key={group.id}
              className={
                groupIdx > 0
                  ? sidebarCollapsed
                    ? "mt-2 border-t border-[var(--border-subtle)] pt-2"
                    : "mt-3.5"
                  : ""
              }
            >
              {!sidebarCollapsed && (
                <div className="mb-1 px-2.5 text-[11.5px] font-medium tracking-wider text-[var(--text-muted)] select-none">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActivePage(item.id)}
                      title={sidebarCollapsed ? `${group.title} · ${item.label}` : undefined}
                      className={`flex w-full cursor-pointer items-center rounded-[var(--radius-xs)] text-[13.5px] transition-colors ${
                        sidebarCollapsed
                          ? "justify-center px-0 py-2.5"
                          : "gap-2.5 px-2.5 py-2 text-left"
                      } ${
                        active
                          ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* 底部模型状态 */}
        {!sidebarCollapsed ? (
          <div className="border-t border-[var(--border-default)] px-3.5 py-2.5 text-[12.5px]">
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
            <div className="mt-0.5 truncate font-mono-data text-[12px] text-[var(--text-secondary)]">
              {primaryProvider?.hasKey ? primaryProvider.name : "前往系统设置填写密钥"}
            </div>
          </div>
        ) : (
          <div className="flex justify-center border-t border-[var(--border-default)] py-2.5">
            <span
              title={primaryProvider?.hasKey ? `模型已配置：${primaryProvider.name}` : "模型未配置"}
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: primaryProvider?.hasKey
                  ? "var(--status-pass)"
                  : "var(--text-muted)",
              }}
            />
          </div>
        )}
      </aside>

      {/* 右侧主列 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 紧凑桌面顶部栏 */}
        <header className="flex h-[44px] shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5">
          <div className="flex items-center gap-2">
            <button
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "展开侧边栏 (Ctrl+B)" : "收起侧边栏 (Ctrl+B)"}
              className="btn-ghost !p-1.5"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <button
              onClick={() => setCommandOpen(true)}
              className="flex w-72 cursor-pointer items-center justify-between rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[13px] text-[var(--text-muted)] hover:border-[var(--border-strong)]"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5" />
                <span>搜索页面、工程或 Bug...</span>
              </span>
              <kbd className="font-mono-data text-[12px] text-[var(--text-secondary)]">Ctrl+K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-[13px]">
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title="切换浅色/深色主题"
              className="btn-ghost !px-2 !py-1.5"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span className="hidden sm:inline">{theme === "dark" ? "浅色" : "深色"}</span>
            </button>
          </div>
        </header>

        {/* 主内容区：工作台全画幅铺满，其他页面舒适居中留白 */}
        <main
          className={
            isFullBleedWorkbench
              ? "flex-1 overflow-hidden bg-[var(--bg-surface)]"
              : "flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-8 py-6"
          }
        >
          {children}
        </main>

        {/* 底部 IDE 状态栏（对标 VS Code / JetBrains） */}
        <footer className="flex h-[26px] shrink-0 items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-sidebar)] px-3.5 font-mono-data text-[12px] text-[var(--text-secondary)]">
          <div className="flex items-center gap-4 truncate">
            <span className="flex items-center gap-1.5">
              {hardwareStatus.serialConnected ? (
                <Wifi className="h-3.5 w-3.5 text-[var(--status-pass)]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
              <span>
                {hardwareStatus.serialPort || "未选择串口"} · {hardwareStatus.baudRate} bps
              </span>
            </span>
            {activeProject && (
              <span className="hidden truncate text-[var(--text-muted)] md:inline">
                {activeProject.name} ({activeProject.profile.chip.split(" ")[0]})
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 shrink-0 text-[var(--text-muted)]">
            <span>Ctrl+B 收放侧栏</span>
            <span>Ctrl+K 命令面板</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
