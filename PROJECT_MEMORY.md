# 项目记忆文档（PROJECT_MEMORY）— 新终端接续指南

> 最后同步时间：2026-12-25（v2.2 FSRS 融合 + 干净出厂单文件版）
> 项目根目录：`D:\Projects\Embedded`
> 用途：供新开的终端/Agent 会话快速恢复全部上下文、架构约定、构建命令与待办事项。

---

## 一、产品定位与核心原则
- **产品**：嵌入式项目陪跑导师（Tauri 2 + React 19 + TypeScript + Tailwind CSS v4 + SQLite）
- **核心定位**：陪物联网/嵌入式学生把真实硬件项目做完，把每次报错沉淀为个人 Bug 图谱，并通过 **FSRS 间隔重复调度** 驱动能力画像与每日计划。
- **不可违背原则**：
  1. **干净出厂**：零预置个人项目、零假 Bug/器件/分数/对话，仅保留公共资产（离线知识库、供应商预设、崩溃签名库、3 题摸底测评）；
  2. **UI 工程图纸风红线**：最小字号 13px、正文 14px、三级标题拉开差距、零装饰性英文标签、零卡片套卡片、区块间距 24px / 内边距 20px / 最大宽度收窄居中、每页仅 1 个橙色主按钮；
  3. **开源合规**：`THIRD_PARTY_NOTICES.md` 已列明全部 MIT / Apache-2.0 / MPL-2.0 依赖与借鉴来源；Lumen Study (AGPL-3.0) 与司南 (MIT+NO CLAUDE) 严格零代码复用。

---

## 二、当前已完成的全部能力（v2.2）
1. **欢迎态驾驶舱 & 全站空状态**：
   - 无项目时展示产品定位 + 三入口（导入已有工程 / 新建项目 / 先逛逛）；
   - 有项目时严格 4 区块：今日计划（主视觉，支持总时长上限 30/45/60/90/120m 截断 + FSRS 到期保持率标注）、里程碑进度、最近 Bug、硬件状态。
2. **真 IDE 项目工作台（对标 Embedist）**：
   - Rust 原生工程目录识别与文件夹选择器（`pick_project_folder` / `detect_hardware_project` / `list_project_tree` / `read_project_file` / `write_project_file`）；
   - 本地离线打包的 **Monaco 多标签编辑器**（`Ctrl+S` 保存、编译器错误行 `文件:行:列` 点击跳转）；
   - 底部 **真实串口监视器**（Rust `serialport` v4：枚举 COM 口、波特率、实时日志流、CRLF 发送、日志落盘）；
   - 工具栏一键编译、高风险烧录二次确认闸门+审计日志、机器判卷（PASS/FAIL/TIMEOUT + Cortex-M CFSR/HFSR/BFAR 解码）。
3. **四专家对话（对标 Embedder 防幻觉）**：
   - 未配置模型 Key 且未启用 Ollama 时拦截并引导配置，不假装能对话；
   - 自动注入板卡上下文（芯片/串口/外设/当前编辑文件片段/构建输出）；
   - 强阈值本地知识库溯源，未命中明确声明「知识库无此依据，以下为推测」，末尾固定三段：**【结论】/【依据出处】/【验证方法】**。
4. **FSRS 调度融合（基于 `ts-fsrs` MIT）**：
   - 核心引擎：`src/lib/fsrsEngine.ts` + `src/lib/projectFactory.ts` + `src/store/useAppStore.ts`；
   - 每个 `KnowledgeNode` 挂载真实 `ts-fsrs` 卡片（`stability/difficulty/reps/lapses/lastReview/dueDate/state`），全部评分写入 `reviewLogs`；
   - 日志 FAIL → `Again`、日志 PASS / Bug 解决 / 专家确认理解 → `Good`、攻坚练习答错 `Again` / 答对 `Good` / 20 秒内答对 `Easy`；
   - 能力画像维度分 = 该维度 FSRS 卡平均保持率（无卡片维度显示「未测评」），支持展开查看卡片稳定度/到期日/复习历史。
5. **离线知识库、器件仓与 CC Switch 设置**：
   - 本地 BM25+标签混合检索、个人知识层导入；
   - 器件仓录入/BOM 导入与三档项目推荐；
   - Windows 凭据管理器加密存 API Key（`keyring`）、SQLite 本地持久化（`rusqlite`）、二次确认清空本地数据。

---

## 三、关键文件路径索引
- 核心状态：`src/store/useAppStore.ts`
- FSRS 引擎：`src/lib/fsrsEngine.ts`
- 动态计划与画像计算：`src/lib/projectFactory.ts`
- 机器判卷与错误解析：`src/lib/judge.ts`
- 专家防幻觉与三段输出：`src/lib/llm.ts`
- IDE 编辑器与串口面板：`src/components/ide/CodeWorkspace.tsx`、`src/components/ide/BottomTerminalPanel.tsx`
- Rust 原生后端：`src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`
- 交付与许可文档：`DELIVERY.md`、`THIRD_PARTY_NOTICES.md`、`docs/learning-notes.md`、`docs/design-system.md`

---

## 四、单文件 `.exe` 打包与临时工具链说明
- **临时 Rust 工具链**：隔离安装在 `D:\Projects\Embedded\.rust-tmp`（配合本机 `D:\Tools\MinGW\llvm-mingw-20260224-ucrt-x86_64\llvm-mingw-20260224-ucrt-x86_64\bin`，未污染系统 PATH，未装 VS Build Tools）。
- **单文件便携 `.exe` 编译命令**：
  1. 先编 Tauri 主程序：`npm run tauri -- build --no-bundle`（设 `RUSTUP_HOME`、`CARGO_HOME` 与 `PATH`）；
  2. 再编自释放单文件外壳（内嵌 `embedded-mentor.exe` + `WebView2Loader.dll`，零第三方 DLL 依赖）：
     `rustc -O .rust-tmp/portable_launcher.rs -C link-arg=.rust-tmp/icon.o -o release/EmbeddedMentor.exe`
- **当前最新成品**：
  - `D:\Projects\Embedded\release\EmbeddedMentor.exe`（单文件便携版，可直接发给他人双击运行）
  - `D:\Projects\Embedded\EmbeddedMentor-v2.2-FSRS验收包.zip`
- **项目最终结束清理临时工具链**：`Remove-Item -Recurse -Force "D:\Projects\Embedded\.rust-tmp"`

---

## 五、后续可继续推进的方向
1. 接入委托人提供的真实本地硬件工程路径做真机编译、烧录与 COM 口实时串口流联调；
2. 如需比赛答辩，可基于 `DELIVERY.md` 与 `docs/learning-notes.md` 制作答辩 PPT 与 3 分钟录屏；
3. 确认全部迭代结束后删除 `.rust-tmp` 释放磁盘空间。
