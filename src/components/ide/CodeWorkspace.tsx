import { useCallback, useEffect, useRef, useState } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import {
  nativeListProjectTree,
  nativeReadProjectFile,
  nativeWriteProjectFile,
  type FileTreeNode,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";

// 绑定本地打包的 monaco-editor，确保桌面端 100% 离线可用，不依赖外网 CDN
loader.config({ monaco });

interface OpenTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
}

export interface EditorJumpTarget {
  file: string;
  line: number;
  col?: number;
  seq: number;
}

function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "c";
  if (lower.endsWith(".cpp") || lower.endsWith(".hpp") || lower.endsWith(".cc") || lower.endsWith(".ino"))
    return "cpp";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".rs")) return "rust";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  if (lower.endsWith(".xml")) return "xml";
  if (lower.endsWith(".ini") || lower.endsWith(".cfg")) return "ini";
  if (lower.endsWith(".sh")) return "shell";
  return "plaintext";
}

function flattenFiles(nodes: FileTreeNode[]): FileTreeNode[] {
  const out: FileTreeNode[] = [];
  for (const n of nodes) {
    if (n.isDir && n.children) {
      out.push(...flattenFiles(n.children));
    } else if (!n.isDir) {
      out.push(n);
    }
  }
  return out;
}

export function CodeWorkspace({
  projectPath,
  projectChip,
  jumpTarget,
}: {
  projectPath: string;
  projectChip: string;
  jumpTarget: EditorJumpTarget | null;
}) {
  const theme = useAppStore((s) => s.theme);
  const setEditorContext = useAppStore((s) => s.setEditorContext);

  const [tree, setTree] = useState<FileTreeNode[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string>("");
  const [saveMessage, setSaveMessage] = useState<string>("");

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const activeTab = tabs.find((t) => t.path === activeTabPath) ?? null;

  const resolvedDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const loadTree = useCallback(async () => {
    const nodes = await nativeListProjectTree(projectPath, projectChip);
    setTree(nodes);
    // 默认展开第一层目录
    const initExp: Record<string, boolean> = {};
    nodes.forEach((n) => {
      if (n.isDir) {
        initExp[n.path] = true;
        n.children?.forEach((c) => {
          if (c.isDir) initExp[c.path] = true;
        });
      }
    });
    setExpanded(initExp);

    // 若尚未打开标签，自动打开第一个源码文件
    const allFiles = flattenFiles(nodes);
    const preferred =
      allFiles.find((f) => /main\.(c|cpp|py|rs|ino)$/i.test(f.name)) ?? allFiles[0];
    if (preferred) {
      try {
        const content = await nativeReadProjectFile(preferred.path);
        setTabs([{ path: preferred.path, name: preferred.name, content, savedContent: content }]);
        setActiveTabPath(preferred.path);
        setEditorContext(preferred.relPath || preferred.name, content.slice(0, 800));
      } catch {
        // ignore read error
      }
    } else {
      setTabs([]);
      setActiveTabPath("");
    }
  }, [projectPath, projectChip, setEditorContext]);

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  const openFile = useCallback(
    async (filePath: string, fileName?: string): Promise<boolean> => {
      const existing = tabs.find((t) => t.path === filePath);
      if (existing) {
        setActiveTabPath(filePath);
        setEditorContext(existing.name, existing.content.slice(0, 800));
        return true;
      }
      try {
        const content = await nativeReadProjectFile(filePath);
        const name = fileName || filePath.split(/[\\/]/).pop() || filePath;
        setTabs((prev) => [
          ...prev,
          { path: filePath, name, content, savedContent: content },
        ]);
        setActiveTabPath(filePath);
        setEditorContext(name, content.slice(0, 800));
        return true;
      } catch (err) {
        setSaveMessage(`打开失败：${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
    },
    [tabs, setEditorContext]
  );

  // 响应编译器错误行点击跳转（file:line:col）
  useEffect(() => {
    if (!jumpTarget) return;
    const normTarget = jumpTarget.file.replace(/\\/g, "/").toLowerCase();
    const allFiles = flattenFiles(tree);
    const matched = allFiles.find(
      (f) =>
        f.relPath.toLowerCase() === normTarget ||
        f.path.replace(/\\/g, "/").toLowerCase().endsWith(normTarget) ||
        f.name.toLowerCase() === normTarget.split("/").pop()
    );
    const targetPath = matched ? matched.path : jumpTarget.file;

    void openFile(targetPath, matched?.name).then((ok) => {
      if (!ok) return;
      window.setTimeout(() => {
        const ed = editorRef.current;
        if (!ed) return;
        ed.revealLineInCenter(jumpTarget.line);
        ed.setPosition({
          lineNumber: jumpTarget.line,
          column: jumpTarget.col || 1,
        });
        ed.focus();
      }, 120);
    });
  }, [jumpTarget, tree, openFile]);

  const handleSaveCurrent = useCallback(async () => {
    const current = tabs.find((t) => t.path === activeTabPath);
    if (!current) return;
    try {
      await nativeWriteProjectFile(current.path, current.content);
      setTabs((prev) =>
        prev.map((t) =>
          t.path === current.path ? { ...t, savedContent: t.content } : t
        )
      );
      setEditorContext(current.name, current.content.slice(0, 800));
      setSaveMessage(`已保存 ${current.name}`);
      window.setTimeout(() => setSaveMessage(""), 2000);
    } catch (err) {
      setSaveMessage(`保存失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }, [tabs, activeTabPath, setEditorContext]);

  const handleCloseTab = (path: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== path);
      if (activeTabPath === path) {
        setActiveTabPath(next[next.length - 1]?.path ?? "");
      }
      return next;
    });
  };

  const handleEditorMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyS, () => {
      void handleSaveCurrent();
    });
  };

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const isOpen = Boolean(expanded[node.path]);
      const isActive = activeTabPath === node.path;
      return (
        <div key={node.path}>
          <button
            onClick={() => {
              if (node.isDir) {
                setExpanded((e) => ({ ...e, [node.path]: !e[node.path] }));
              } else {
                void openFile(node.path, node.name);
              }
            }}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            className={`flex w-full cursor-pointer items-center gap-1.5 py-1.5 pr-2 text-left text-[13px] transition-colors ${
              isActive
                ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            {node.isDir ? (
              <>
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                )}
                <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
              </>
            ) : (
              <FileCode2 className="ml-4 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
          {node.isDir && isOpen && node.children && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="blueprint-card flex h-[430px] overflow-hidden">
      {/* 左侧工程文件树 */}
      <aside className="flex w-[224px] shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-default)] px-3 py-2 text-[13px]">
          <span className="font-semibold text-[var(--text-primary)]">工程文件</span>
          <button
            onClick={() => void loadTree()}
            title="刷新文件树"
            className="btn-ghost !p-1"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto py-1">
          {tree.length === 0 ? (
            <div className="p-3 text-[13px] text-[var(--text-muted)]">目录为空</div>
          ) : (
            renderTreeNodes(tree)
          )}
        </div>
      </aside>

      {/* 右侧多标签 + Monaco 编辑器 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 多标签栏 */}
        <div className="flex h-[38px] items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-subtle)]">
          <div className="flex h-full items-center overflow-x-auto">
            {tabs.map((tab) => {
              const dirty = tab.content !== tab.savedContent;
              const active = tab.path === activeTabPath;
              return (
                <div
                  key={tab.path}
                  onClick={() => setActiveTabPath(tab.path)}
                  className={`flex h-full cursor-pointer items-center gap-2 border-r border-[var(--border-default)] px-3 text-[13px] ${
                    active
                      ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60"
                  }`}
                >
                  <span className="font-mono-data">{tab.name}</span>
                  {dirty && <span className="text-[var(--accent)]">●</span>}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.path);
                    }}
                    className="cursor-pointer border-none bg-transparent p-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2 px-3 text-[13px]">
            {saveMessage && (
              <span className="text-[var(--status-pass)]">{saveMessage}</span>
            )}
            {activeTab && (
              <button onClick={() => void handleSaveCurrent()} className="btn-ghost !py-1">
                <Save className="h-3.5 w-3.5" />
                <span>保存 (Ctrl+S)</span>
              </button>
            )}
          </div>
        </div>

        {/* Monaco 代码编辑区 */}
        <div className="flex-1 overflow-hidden">
          {activeTab ? (
            <Editor
              height="100%"
              language={detectLanguage(activeTab.name)}
              theme={resolvedDark ? "vs-dark" : "vs"}
              value={activeTab.content}
              onMount={handleEditorMount}
              onChange={(val) => {
                const nextVal = val ?? "";
                setTabs((prev) =>
                  prev.map((t) =>
                    t.path === activeTab.path ? { ...t, content: nextVal } : t
                  )
                );
              }}
              options={{
                fontSize: 14,
                fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                wordWrap: "off",
              }}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[14px] text-[var(--text-muted)]">
              从左侧文件树点击任意源码文件开始编辑
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
