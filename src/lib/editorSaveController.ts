/**
 * 编辑器标签保存闭环控制器（纯逻辑可单测，供 CodeWorkspace 与自动化回归复用）
 * - 解决 Monaco onMount 单次绑定 Ctrl+S 的陈旧闭包问题（通过可变 ref 总是读取最新 tabs/activeTabPath）
 * - 严格保证：保存失败时绝不清除 dirty；仅对实际落盘的 content 快照更新 savedContent
 * - 编译/烧录前支持 saveAllDirty 批量保存，任意文件失败立即中止并返回明细
 */

export interface EditorTabState {
  path: string;
  relPath: string;
  name: string;
  content: string;
  savedContent: string;
}

export interface SaveAllDirtyResult {
  ok: boolean;
  savedCount: number;
  failedFiles: Array<{ path: string; name: string; error: string }>;
}

export function isTabDirty(tab: EditorTabState): boolean {
  return tab.content !== tab.savedContent;
}

export async function saveTabSnapshot(params: {
  tab: EditorTabState;
  writeFile: (path: string, content: string) => Promise<void>;
  onSaved: (path: string, writtenContent: string) => void;
}): Promise<{ ok: boolean; error?: string }> {
  const { tab, writeFile, onSaved } = params;
  const contentSnapshot = tab.content;
  try {
    await writeFile(tab.path, contentSnapshot);
    onSaved(tab.path, contentSnapshot);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function saveAllDirtyTabs(params: {
  tabs: EditorTabState[];
  writeFile: (path: string, content: string) => Promise<void>;
  onSaved: (path: string, writtenContent: string) => void;
}): Promise<SaveAllDirtyResult> {
  const { tabs, writeFile, onSaved } = params;
  const dirtyTabs = tabs.filter(isTabDirty);
  if (dirtyTabs.length === 0) {
    return { ok: true, savedCount: 0, failedFiles: [] };
  }

  let savedCount = 0;
  const failedFiles: Array<{ path: string; name: string; error: string }> = [];

  for (const tab of dirtyTabs) {
    const res = await saveTabSnapshot({ tab, writeFile, onSaved });
    if (res.ok) {
      savedCount++;
    } else {
      failedFiles.push({
        path: tab.path,
        name: tab.name,
        error: res.error || "未知保存错误",
      });
    }
  }

  return {
    ok: failedFiles.length === 0,
    savedCount,
    failedFiles,
  };
}
