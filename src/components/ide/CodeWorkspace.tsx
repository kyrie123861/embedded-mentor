import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Save,
  SaveAll,
  X,
} from "lucide-react";
import {
  isTabDirty,
  saveAllDirtyTabs,
  saveTabSnapshot,
  type EditorTabState,
  type SaveAllDirtyResult,
} from "@/lib/editorSaveController";
import {
  getDefaultDraftFiles,
  isDraftVirtualPath,
  isTauriRuntime,
  nativeCheckWorkspaceConflicts,
  nativeInitProjectWorkspace,
  nativeLoadProjectTree,
  nativePickProjectFolder,
  nativePickSaveFile,
  nativeReadProjectFile,
  nativeWriteProjectFile,
  nativeWriteTextFile,
  type FileTreeNode,
} from "@/lib/tauriBridge";
import { useAppStore } from "@/store/useAppStore";

// 绑定本地打包的 monaco-editor，确保桌面端 100% 离线可用，不依赖外网 CDN
loader.config({ monaco });

export interface EditorJumpTarget {
  file: string;
  line: number;
  col?: number;
  seq: number;
}

export interface CodeWorkspaceHandle {
  saveCurrent: () => Promise<boolean>;
  saveAllDirty: () => Promise<SaveAllDirtyResult>;
  hasDirtyTabs: () => boolean;
  isDraftWorkspace: () => boolean;
}

const TREE_WIDTH_KEY = "em_ide_tree_width";

function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "c";
  if (
    lower.endsWith(".cpp") ||
    lower.endsWith(".hpp") ||
    lower.endsWith(".cc") ||
    lower.endsWith(".ino")
  )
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

interface PendingBindConflict {
  targetDir: string;
  conflicts: string[];
  filesToWrite: Array<{ relPath: string; content: string }>;
}

export const CodeWorkspace = forwardRef<
  CodeWorkspaceHandle,
  {
    projectId: string;
    projectName: string;
    projectPath: string;
    projectChip: string;
    projectType: string;
    jumpTarget: EditorJumpTarget | null;
    onBindProjectPath: (newPath: string) => void;
  }
>(function CodeWorkspace(
  {
    projectId,
    projectName,
    projectPath,
    projectChip,
    projectType,
    jumpTarget,
    onBindProjectPath,
  },
  ref
) {
  const theme = useAppStore((s) => s.theme);
  const setEditorContext = useAppStore((s) => s.setEditorContext);
  const setDraftFile = useAppStore((s) => s.setDraftFile);
  const clearProjectDrafts = useAppStore((s) => s.clearProjectDrafts);

  const [tree, setTree] = useState<FileTreeNode[]>([]);
  const [isDraftMode, setIsDraftMode] = useState<boolean>(false);
  const [draftReason, setDraftReason] = useState<string>("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [tabs, setTabs] = useState<EditorTabState[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string>("");
  const [saveNotice, setSaveNotice] = useState<{
    kind: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  // 未保存变更二次确认（关闭 dirty 标签 / 刷新文件树）
  const [dirtyConfirm, setDirtyConfirm] = useState<
    | { kind: "close-tab"; tabPath: string; tabName: string }
    | { kind: "refresh-tree"; dirtyNames: string[] }
    | null
  >(null);

  // 绑定目录覆盖冲突二次确认（禁止静默覆盖已有文件）
  const [bindConflict, setBindConflict] = useState<PendingBindConflict | null>(null);
  const [bindingBusy, setBindingBusy] = useState(false);

  const [treeOpen, setTreeOpen] = useState(true);
  const [treeWidth, setTreeWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(TREE_WIDTH_KEY));
      return saved >= 150 && saved <= 420 ? saved : 224;
    } catch {
      return 224;
    }
  });
  const [draggingTree, setDraggingTree] = useState(false);

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 关键：用 ref 保持最新 tabs / activeTabPath / isDraftMode / saveHandler，彻底消除 Monaco onMount 陈旧闭包
  const tabsRef = useRef<EditorTabState[]>(tabs);
  const activeTabPathRef = useRef<string>(activeTabPath);
  const isDraftModeRef = useRef<boolean>(isDraftMode);
  const saveCurrentRef = useRef<() => Promise<boolean>>(async () => false);

  tabsRef.current = tabs;
  activeTabPathRef.current = activeTabPath;
  isDraftModeRef.current = isDraftMode;

  const activeTab = tabs.find((t) => t.path === activeTabPath) ?? null;

  const resolvedDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    if (!draggingTree) return;
    const onMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = Math.min(420, Math.max(150, Math.round(e.clientX - rect.left)));
      setTreeWidth(next);
    };
    const onUp = () => {
      setDraggingTree(false);
      try {
        localStorage.setItem(TREE_WIDTH_KEY, String(treeWidth));
      } catch {
        // ignore
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingTree, treeWidth]);

  const markTabSaved = useCallback((path: string, writtenContent: string) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.path === path ? { ...t, savedContent: writtenContent } : t
      )
    );
  }, []);

  const writeFileWithDraftPersistence = useCallback(
    async (path: string, content: string) => {
      if (isDraftVirtualPath(path)) {
        await nativeWriteProjectFile(path, content);
        setDraftFile(path, content);
        return;
      }
      await nativeWriteProjectFile(path, content);
    },
    [setDraftFile]
  );

  const loadTreeForce = useCallback(async () => {
    try {
      const persistedDrafts = useAppStore.getState().draftFiles;
      const res = await nativeLoadProjectTree(
        projectPath,
        projectChip,
        projectId,
        persistedDrafts
      );
      setTree(res.nodes);
      setIsDraftMode(res.isDraft);
      setDraftReason(res.reason ?? "");
      const initExp: Record<string, boolean> = {};
      res.nodes.forEach((n) => {
        if (n.isDir) {
          initExp[n.path] = true;
          n.children?.forEach((c) => {
            if (c.isDir) initExp[c.path] = true;
          });
        }
      });
      setExpanded(initExp);

      const allFiles = flattenFiles(res.nodes);
      const preferred =
        allFiles.find((f) => /main\.(c|cpp|py|rs|ino)$/i.test(f.name)) ?? allFiles[0];
      if (preferred) {
        try {
          const content = await nativeReadProjectFile(preferred.path, persistedDrafts);
          setTabs([
            {
              path: preferred.path,
              relPath: preferred.relPath,
              name: preferred.name,
              content,
              savedContent: content,
            },
          ]);
          setActiveTabPath(preferred.path);
          setEditorContext(preferred.relPath || preferred.name, content.slice(0, 800));
        } catch (err) {
          setSaveNotice({
            kind: "error",
            text: `打开初始文件失败：${err instanceof Error ? err.message : String(err)}`,
          });
        }
      } else {
        setTabs([]);
        setActiveTabPath("");
      }
    } catch (err) {
      setSaveNotice({
        kind: "error",
        text: `加载工程文件树失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, [projectId, projectPath, projectChip, setEditorContext]);

  useEffect(() => {
    void loadTreeForce();
  }, [loadTreeForce]);

  const openFile = useCallback(
    async (filePath: string, fileName?: string, relPath?: string): Promise<boolean> => {
      const existing = tabsRef.current.find((t) => t.path === filePath);
      if (existing) {
        setActiveTabPath(filePath);
        setEditorContext(existing.name, existing.content.slice(0, 800));
        return true;
      }
      try {
        const persistedDrafts = useAppStore.getState().draftFiles;
        const content = await nativeReadProjectFile(filePath, persistedDrafts);
        const name = fileName || filePath.split(/[\\/]/).pop() || filePath;
        setTabs((prev) => [
          ...prev,
          {
            path: filePath,
            relPath: relPath || name,
            name,
            content,
            savedContent: content,
          },
        ]);
        setActiveTabPath(filePath);
        setEditorContext(name, content.slice(0, 800));
        return true;
      } catch (err) {
        setSaveNotice({
          kind: "error",
          text: `打开失败：${err instanceof Error ? err.message : String(err)}`,
        });
        return false;
      }
    },
    [setEditorContext]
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

    void openFile(targetPath, matched?.name, matched?.relPath).then((ok) => {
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

  const handleSaveCurrent = useCallback(async (): Promise<boolean> => {
    const current = tabsRef.current.find((t) => t.path === activeTabPathRef.current);
    if (!current) return false;

    const res = await saveTabSnapshot({
      tab: current,
      writeFile: writeFileWithDraftPersistence,
      onSaved: markTabSaved,
    });

    if (!res.ok) {
      setSaveNotice({
        kind: "error",
        text: res.error || "保存失败",
      });
      return false;
    }

    setEditorContext(current.name, current.content.slice(0, 800));
    if (isDraftVirtualPath(current.path)) {
      setSaveNotice({
        kind: "warn",
        text: `草稿 ${current.name} 已持久化至本地数据库（尚未落盘为真实工程文件，点击「绑定目录落盘」或「另存为」写入磁盘）。`,
      });
    } else {
      setSaveNotice({ kind: "ok", text: `已落盘保存 ${current.name}` });
      window.setTimeout(() => {
        setSaveNotice((cur) => (cur?.kind === "ok" ? null : cur));
      }, 2600);
    }
    return true;
  }, [writeFileWithDraftPersistence, markTabSaved, setEditorContext]);

  saveCurrentRef.current = handleSaveCurrent;

  const handleSaveAllDirty = useCallback(async (): Promise<SaveAllDirtyResult> => {
    const res = await saveAllDirtyTabs({
      tabs: tabsRef.current,
      writeFile: writeFileWithDraftPersistence,
      onSaved: markTabSaved,
    });
    if (!res.ok) {
      const detail = res.failedFiles.map((f) => `${f.name}: ${f.error}`).join("；");
      setSaveNotice({
        kind: "error",
        text: `批量保存失败（已保留未保存标记）：${detail}`,
      });
    } else if (res.savedCount > 0) {
      setSaveNotice({ kind: "ok", text: `已自动保存 ${res.savedCount} 个修改文件` });
      window.setTimeout(() => {
        setSaveNotice((cur) => (cur?.kind === "ok" ? null : cur));
      }, 2400);
    }
    return res;
  }, [writeFileWithDraftPersistence, markTabSaved]);

  useImperativeHandle(
    ref,
    () => ({
      saveCurrent: () => saveCurrentRef.current(),
      saveAllDirty: () => handleSaveAllDirty(),
      hasDirtyTabs: () => tabsRef.current.some(isTabDirty),
      isDraftWorkspace: () => isDraftModeRef.current,
    }),
    [handleSaveAllDirty]
  );

  // 收集当前草稿工程需要写入磁盘的文件清单
  const collectDraftFilesForBind = useCallback((): Array<{
    relPath: string;
    content: string;
  }> => {
    const persistedDrafts = useAppStore.getState().draftFiles;
    const map = new Map<string, string>();
    for (const def of getDefaultDraftFiles(projectId, projectChip)) {
      const stored = Object.prototype.hasOwnProperty.call(persistedDrafts, def.path)
        ? persistedDrafts[def.path]
        : def.content;
      map.set(def.relPath, stored);
    }
    for (const tab of tabsRef.current) {
      if (isDraftVirtualPath(tab.path) && tab.relPath) {
        map.set(tab.relPath, tab.content);
      }
    }
    return Array.from(map.entries()).map(([relPath, content]) => ({
      relPath,
      content,
    }));
  }, [projectId, projectChip]);

  const executeBindToDisk = useCallback(
    async (
      targetDir: string,
      filesToWrite: Array<{ relPath: string; content: string }>,
      overwriteConflicts: boolean,
      conflictSet: Set<string>
    ) => {
      setBindingBusy(true);
      try {
        // 先确保目录存在；仅当目录完全为空时初始化骨架（已有目录绝不静默覆盖）
        const canonical = await nativeInitProjectWorkspace(
          targetDir,
          projectName,
          projectChip,
          projectType
        );
        let written = 0;
        let skipped = 0;
        for (const f of filesToWrite) {
          const isConflict = conflictSet.has(f.relPath.replace(/\\/g, "/"));
          if (isConflict && !overwriteConflicts) {
            skipped++;
            continue;
          }
          const absTarget = `${canonical}\\${f.relPath.replace(/\//g, "\\")}`;
          await nativeWriteTextFile(absTarget, f.content);
          written++;
        }
        clearProjectDrafts(projectId);
        onBindProjectPath(canonical);
        setBindConflict(null);
        setSaveNotice({
          kind: "ok",
          text: `工程已落盘至 ${canonical}（写入 ${written} 个文件${skipped > 0 ? `，保留原有 ${skipped} 个文件未覆盖` : ""}）`,
        });
      } catch (err) {
        setSaveNotice({
          kind: "error",
          text: `绑定目录失败：${err instanceof Error ? err.message : String(err)}`,
        });
      } finally {
        setBindingBusy(false);
      }
    },
    [projectId, projectName, projectChip, projectType, clearProjectDrafts, onBindProjectPath]
  );

  // 绑定真实目录前：先检测目标目录覆盖冲突，存在冲突必须二次确认，严禁静默覆盖
  const handleBindFolderToDisk = useCallback(async () => {
    if (!isTauriRuntime()) {
      setSaveNotice({
        kind: "warn",
        text: "浏览器预览模式无法绑定系统磁盘目录，请在桌面版 EmbeddedMentor.exe 中操作。",
      });
      return;
    }
    setBindingBusy(true);
    try {
      const picked = await nativePickProjectFolder();
      if (!picked) return;
      const filesToWrite = collectDraftFilesForBind();
      const conflicts = await nativeCheckWorkspaceConflicts(
        picked,
        filesToWrite.map((f) => f.relPath)
      );
      if (conflicts.length > 0) {
        setBindConflict({
          targetDir: picked,
          conflicts,
          filesToWrite,
        });
        return;
      }
      await executeBindToDisk(picked, filesToWrite, false, new Set());
    } catch (err) {
      setSaveNotice({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBindingBusy(false);
    }
  }, [collectDraftFilesForBind, executeBindToDisk]);

  // 当前文件另存为到指定磁盘位置
  const handleSaveAs = useCallback(async () => {
    const current = tabsRef.current.find((t) => t.path === activeTabPathRef.current);
    if (!current) return;
    if (!isTauriRuntime()) {
      setSaveNotice({
        kind: "warn",
        text: "浏览器预览模式不支持本地另存为，请在桌面版 EmbeddedMentor.exe 中操作。",
      });
      return;
    }
    try {
      const picked = await nativePickSaveFile(
        "将当前源码另存为",
        current.name,
        "源码与文本 (*.c;*.h;*.cpp;*.hpp;*.py;*.txt;*.md)|*.c;*.h;*.cpp;*.hpp;*.py;*.txt;*.md|所有文件 (*.*)|*.*"
      );
      if (!picked) return;
      await nativeWriteTextFile(picked, current.content);
      const newName = picked.split(/[\\/]/).pop() || current.name;
      setTabs((prev) =>
        prev.map((t) =>
          t.path === current.path
            ? { ...t, path: picked, name: newName, savedContent: t.content }
            : t
        )
      );
      setActiveTabPath(picked);
      setEditorContext(newName, current.content.slice(0, 800));
      setSaveNotice({ kind: "ok", text: `已另存为：${picked}` });
    } catch (err) {
      setSaveNotice({
        kind: "error",
        text: `另存为失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, [setEditorContext]);

  const forceCloseTab = useCallback((path: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== path);
      if (activeTabPathRef.current === path) {
        setActiveTabPath(next[next.length - 1]?.path ?? "");
      }
      return next;
    });
  }, []);

  const handleRequestCloseTab = (path: string) => {
    const tab = tabsRef.current.find((t) => t.path === path);
    if (tab && isTabDirty(tab)) {
      setDirtyConfirm({ kind: "close-tab", tabPath: tab.path, tabName: tab.name });
      return;
    }
    forceCloseTab(path);
  };

  const handleRequestRefreshTree = () => {
    const dirty = tabsRef.current.filter(isTabDirty);
    if (dirty.length > 0) {
      setDirtyConfirm({
        kind: "refresh-tree",
        dirtyNames: dirty.map((t) => t.name),
      });
      return;
    }
    void loadTreeForce();
  };

  const handleEditorMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    // 始终通过 saveCurrentRef.current 调用最新保存闭包，避免陈旧 tabs/activeTabPath
    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyS, () => {
      void saveCurrentRef.current();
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
                void openFile(node.path, node.name, node.relPath);
              }
            }}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            className={`flex w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-left text-[13px] transition-colors ${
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
    <div
      ref={containerRef}
      className="flex h-full w-full overflow-hidden bg-[var(--bg-surface)]"
    >
      {draggingTree && <div className="fixed inset-0 z-50 cursor-col-resize" />}

      {/* 左侧工程文件树 */}
      {treeOpen && (
        <>
          <aside
            style={{ width: `${treeWidth}px` }}
            className="flex h-full shrink-0 flex-col bg-[var(--bg-sidebar)]"
          >
            <div className="flex h-[36px] shrink-0 items-center justify-between border-b border-[var(--border-default)] px-3 text-[12.5px]">
              <span className="truncate font-semibold text-[var(--text-secondary)]">
                {isDraftMode ? "草稿文件（未落盘）" : "工程文件"}
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  onClick={handleRequestRefreshTree}
                  title="刷新文件树"
                  className="btn-ghost !p-1"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setTreeOpen(false)}
                  title="收起文件树"
                  className="btn-ghost !p-1"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto py-1">
              {tree.length === 0 ? (
                <div className="p-3 text-[13px] text-[var(--text-muted)]">目录为空</div>
              ) : (
                renderTreeNodes(tree)
              )}
            </div>
          </aside>

          <div
            className="split-handle-v"
            data-dragging={draggingTree}
            onMouseDown={(e) => {
              e.preventDefault();
              setDraggingTree(true);
            }}
            title="左右拖拽调整文件树宽度"
          />
        </>
      )}

      {/* 右侧多标签 + Monaco 编辑器 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 多标签栏 */}
        <div className="flex h-[36px] shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-subtle)]">
          <div className="flex h-full min-w-0 items-center overflow-x-auto">
            {!treeOpen && (
              <button
                onClick={() => setTreeOpen(true)}
                title="展开文件树"
                className="flex h-full cursor-pointer items-center border-r border-[var(--border-default)] px-2.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <PanelLeftOpen className="h-3.5 w-3.5" />
              </button>
            )}
            {tabs.map((tab) => {
              const dirty = isTabDirty(tab);
              const active = tab.path === activeTabPath;
              const tabDraft = isDraftVirtualPath(tab.path);
              return (
                <div
                  key={tab.path}
                  onClick={() => setActiveTabPath(tab.path)}
                  title={tabDraft ? "未落盘草稿（已自动持久化至本地数据库）" : tab.path}
                  className={`flex h-full shrink-0 cursor-pointer items-center gap-2 border-r border-[var(--border-default)] px-3 text-[13px] ${
                    active
                      ? "border-t-2 border-t-[var(--accent)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60"
                  }`}
                >
                  <span className="font-mono-data">{tab.name}</span>
                  {tabDraft && (
                    <span className="rounded-[var(--radius-xs)] bg-[var(--status-warn-soft)] px-1 text-[11px] text-[var(--status-warn)]">
                      草稿
                    </span>
                  )}
                  {dirty && <span className="text-[var(--accent)]">●</span>}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRequestCloseTab(tab.path);
                    }}
                    className="cursor-pointer border-none bg-transparent p-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 px-3 text-[12.5px]">
            {activeTab && (
              <>
                <button
                  onClick={() => void saveCurrentRef.current()}
                  className="btn-ghost !px-2 !py-1"
                  title="保存当前文件 (Ctrl+S)"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>保存</span>
                </button>
                <button
                  onClick={() => void handleSaveAs()}
                  className="btn-ghost !px-2 !py-1"
                  title="另存为到指定本地路径"
                >
                  <SaveAll className="h-3.5 w-3.5" />
                  <span>另存为</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 未落盘草稿提醒条 */}
        {isDraftMode && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--status-warn-soft)] px-3.5 py-1.5 text-[12.5px]">
            <span className="flex items-center gap-1.5 text-[var(--status-warn)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{draftReason || "当前为未落盘草稿（已持久化至本地数据库，重启可恢复）。"}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={bindingBusy}
                onClick={() => void handleBindFolderToDisk()}
                className="btn-secondary !py-0.5 text-[12px]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{bindingBusy ? "检测中..." : "绑定目录落盘"}</span>
              </button>
              {activeTab && (
                <button
                  onClick={() => void handleSaveAs()}
                  className="btn-ghost !py-0.5 text-[12px]"
                >
                  <span>单文件另存为</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 保存结果/错误反馈条 */}
        {saveNotice && (
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-1.5 text-[12.5px]"
            style={{
              backgroundColor:
                saveNotice.kind === "error"
                  ? "var(--status-fail-soft)"
                  : saveNotice.kind === "warn"
                  ? "var(--status-warn-soft)"
                  : "var(--status-pass-soft)",
              color:
                saveNotice.kind === "error"
                  ? "var(--status-fail)"
                  : saveNotice.kind === "warn"
                  ? "var(--status-warn)"
                  : "var(--status-pass)",
            }}
          >
            <span className="min-w-0 flex-1 break-all">{saveNotice.text}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              {saveNotice.kind !== "ok" && (
                <>
                  <button
                    onClick={() => void handleSaveAs()}
                    className="btn-secondary !py-0.5 text-[12px]"
                  >
                    另存为
                  </button>
                  <button
                    onClick={() => void handleBindFolderToDisk()}
                    className="btn-secondary !py-0.5 text-[12px]"
                  >
                    绑定目录落盘
                  </button>
                </>
              )}
              <button
                onClick={() => setSaveNotice(null)}
                className="btn-ghost !p-0.5"
                aria-label="关闭提示"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Monaco 代码编辑区 */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {activeTab ? (
            <Editor
              height="100%"
              language={detectLanguage(activeTab.name)}
              theme={resolvedDark ? "vs-dark" : "vs"}
              value={activeTab.content}
              onMount={handleEditorMount}
              onChange={(val) => {
                const nextVal = val ?? "";
                const targetPath = activeTab.path;
                setTabs((prev) =>
                  prev.map((t) =>
                    t.path === targetPath ? { ...t, content: nextVal } : t
                  )
                );
                // 未落盘草稿实时持久化至 SQLite，确保切页/切项目/重启不丢代码
                if (isDraftVirtualPath(targetPath)) {
                  setDraftFile(targetPath, nextVal);
                }
              }}
              options={{
                fontSize: 14,
                lineHeight: 22,
                fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                wordWrap: "off",
                padding: { top: 8, bottom: 8 },
              }}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[14px] text-[var(--text-muted)]">
              从左侧文件树点击任意源码文件开始编辑
            </div>
          )}
        </div>
      </div>

      {/* 未保存修改确认弹窗（关闭 dirty 标签 / 刷新文件树） */}
      {dirtyConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6">
            <h3 className="section-title m-0">
              {dirtyConfirm.kind === "close-tab"
                ? `关闭前是否保存「${dirtyConfirm.tabName}」？`
                : "刷新文件树前存在未保存修改"}
            </h3>
            <p className="mt-2.5 text-[14px] text-[var(--text-secondary)]">
              {dirtyConfirm.kind === "close-tab"
                ? "当前文件有未保存的修改，直接关闭将丢失本次编辑内容。"
                : `以下文件尚未保存：${dirtyConfirm.dirtyNames.join("、")}。刷新将重新从磁盘加载。`}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button onClick={() => setDirtyConfirm(null)} className="btn-ghost">
                取消
              </button>
              <button
                onClick={() => {
                  const action = dirtyConfirm;
                  setDirtyConfirm(null);
                  if (action.kind === "close-tab") {
                    forceCloseTab(action.tabPath);
                  } else {
                    void loadTreeForce();
                  }
                }}
                className="btn-secondary text-[var(--status-fail)]"
              >
                放弃修改
              </button>
              <button
                onClick={async () => {
                  const action = dirtyConfirm;
                  setDirtyConfirm(null);
                  if (action.kind === "close-tab") {
                    const tab = tabsRef.current.find((t) => t.path === action.tabPath);
                    if (tab) {
                      const res = await saveTabSnapshot({
                        tab,
                        writeFile: writeFileWithDraftPersistence,
                        onSaved: markTabSaved,
                      });
                      if (res.ok) {
                        forceCloseTab(action.tabPath);
                      } else {
                        setSaveNotice({ kind: "error", text: res.error || "保存失败" });
                      }
                    }
                  } else {
                    const res = await handleSaveAllDirty();
                    if (res.ok) {
                      void loadTreeForce();
                    }
                  }
                }}
                className="btn-primary"
              >
                保存并继续
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 绑定目录覆盖冲突二次确认弹窗（禁止静默覆盖） */}
      {bindConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-[var(--radius-sm)] border border-[var(--status-warn)] bg-[var(--bg-surface)] p-6">
            <div className="flex items-center gap-2 text-[var(--status-warn)]">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="section-title m-0">目标目录存在同名文件</h3>
            </div>
            <p className="mt-2.5 text-[13.5px] text-[var(--text-secondary)]">
              目标目录 <span className="font-mono-data">{bindConflict.targetDir}</span> 中已存在以下{" "}
              {bindConflict.conflicts.length} 个文件，为防止误覆盖请确认处理方式：
            </p>
            <ul className="mt-2 max-h-36 overflow-y-auto rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-2 font-mono-data text-[12.5px]">
              {bindConflict.conflicts.map((c) => (
                <li key={c} className="py-0.5">
                  {c}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                disabled={bindingBusy}
                onClick={() => setBindConflict(null)}
                className="btn-ghost"
              >
                取消
              </button>
              <button
                disabled={bindingBusy}
                onClick={() =>
                  void executeBindToDisk(
                    bindConflict.targetDir,
                    bindConflict.filesToWrite,
                    false,
                    new Set(bindConflict.conflicts)
                  )
                }
                className="btn-primary"
              >
                保留已有文件并绑定（推荐）
              </button>
              <button
                disabled={bindingBusy}
                onClick={() =>
                  void executeBindToDisk(
                    bindConflict.targetDir,
                    bindConflict.filesToWrite,
                    true,
                    new Set(bindConflict.conflicts)
                  )
                }
                className="btn-secondary text-[var(--status-fail)]"
              >
                确认覆盖上述文件
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
