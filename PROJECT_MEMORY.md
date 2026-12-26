# 项目记忆文档（PROJECT_MEMORY）— 新终端接续指南

> 最后同步时间：2026-12-26（v2.4.8 修复 `--fresh` 隔离临时数据库与内存密钥会话，全程不读写正式 `app_state`，退出自动清理临时库）
> 项目根目录：`.`（仓库根目录）
> 用途：供新开的终端/Agent 会话快速恢复全部上下文、架构约定、构建命令与待办事项。

---

## 一、产品定位与核心原则
- **产品**：嵌入式项目陪跑导师（Tauri 2 + React 19 + TypeScript + Tailwind CSS v4 + SQLite）
- **核心定位**：嵌入式助手 = 项目陪跑 + 能力攻坚 + 嵌入刷题。陪物联网/嵌入式学生把真实硬件项目做完，把每次报错与刷题错题沉淀为个人错题图谱，并通过 **FSRS 间隔重复调度** 驱动能力攻坚与每日计划。
- **不可违背原则**：
  1. **干净出厂**：零预置个人项目、零假 Bug/器件/分数/对话，仅保留公共资产（离线知识文库、常见芯片手册示例索引、供应商预设、崩溃签名库、3 题摸底测评、343 题嵌入式学习题库）；
  2. **UI 工程图纸风红线**：最小字号 13px、正文 14px、三级标题拉开差距、零装饰性英文标签、零卡片套卡片、区块间距 24px / 内边距 20px / 最大宽度收窄居中、每页仅 1 个橙色主按钮；侧边栏三组九项统一四字命名；
  3. **开源合规**：`./THIRD_PARTY_NOTICES.md` 已列明全部 MIT / Apache-2.0 / MPL-2.0 依赖与借鉴来源；Lumen Study (AGPL-3.0) 与司南 (MIT+NO CLAUDE) 严格零代码复用。

---

## 二、当前已完成的全部能力（v2.4.2）
1. **侧边栏三组九项（统一四字）**：
   - **陪跑组**：`今日驾驶`、`项目陪跑`、`专家对话`
   - **成长组**：`嵌入刷题`、`能力攻坚`、`错题图谱`
   - **资料组**：`知识文库`、`器件仓库`、`系统设置`
   - 同步更新全部页面标题、`Ctrl+K` 命令面板与每日计划文案，界面全面去除「软考」「考证」字样（题库来源说明保留于 `./DELIVERY.md` 与 `./THIRD_PARTY_NOTICES.md`）。
2. **欢迎态今日驾驶 & 全站空状态**：
   - 无项目时展示产品定位 + 四入口（导入已有工程 / 嵌入刷题 / 新建硬件项目 / 知识文库）；
   - 有项目时严格 4 区块：今日/次日计划（主视觉，支持总时长上限 30/45/60/90/120m 截断 + FSRS 到期保持率标注）、里程碑进度、最近 Bug 与错题、硬件状态。
3. **真 IDE 项目陪跑（对标 Embedist）**：
   - Rust 原生工程目录识别与文件夹选择器（`pick_project_folder` / `detect_hardware_project` / `list_project_tree` / `read_project_file` / `write_project_file`）；
   - 本地离线打包的 **Monaco 多标签编辑器**（`Ctrl+S` 保存、编译器错误行 `文件:行:列` 点击跳转）；
   - 底部 **真实串口监视器**（Rust `serialport` v4：枚举 COM 口、波特率、实时日志流、CRLF 发送、日志落盘；创建向导默认留空并提示自动检测）；
   - 工具栏一键编译、高风险烧录二次确认闸门+审计日志、字面量/正则可选的机器判卷（PASS/FAIL/TIMEOUT + Cortex-M CFSR/HFSR/BFAR 解码）。
4. **单对话框自动路由专家对话（对标 Embedder 防幻觉）**：
   - 单一输入框自动识别硬件/固件/Linux-ROS/测试四类问题并切换专家徽标与视角（`./src/lib/expertRouter.ts`），保留 `@硬件`/`@固件`/`@Linux`/`@测试` 点名与手动锁定，继续支持每专家独立模型覆盖；
   - 新增带 Key 自定义供应商若主供应商无 Key 自动升主，专家页有效供应商无 Key 自动回退至有 Key 供应商；未配置任何 Key 且未启用 Ollama 时拦截并引导配置；
   - 自动注入板卡上下文（芯片/串口/外设/当前编辑文件片段/构建输出），强阈值本地知识文库溯源，未命中明确声明「知识库无此依据，以下为推测」，末尾固定三段：**【结论】/【依据出处】/【验证方法】**。
5. **FSRS 调度融合（基于 `ts-fsrs` MIT）**：
   - 核心引擎：`./src/lib/fsrsEngine.ts` + `./src/lib/projectFactory.ts` + `./src/store/useAppStore.ts`；
   - 每个 `KnowledgeNode` 挂载真实 `ts-fsrs` 卡片（`stability/difficulty/reps/lapses/lastReview/dueDate/state`），全部评分写入 `reviewLogs`；
   - 日志 FAIL → `Again`、日志 PASS / Bug 解决 / 专家确认理解 → `Good`、攻坚练习答错 `Again` / 答对 `Good` / 20 秒内答对 `Easy`；
   - 能力攻坚维度分 = 该维度已实测 FSRS 卡平均保持率（无实测卡片维度显示「未测评」），支持展开查看卡片稳定度/到期日/复习历史。
6. **离线知识文库、器件仓库与系统设置**：
   - 本地 BM25 + 1024 维向量混合检索、常见芯片手册示例索引（STM32 / ESP32 / RP2040 / GD32 / 嵌入式 Linux 通用示例）、个人知识层导入、本地 PDF 按页切分；
   - 器件仓库录入/BOM 导入与三档项目推荐；
   - Windows 凭据管理器加密存 API Key（`keyring`）、SQLite 本地持久化（`rusqlite`）、二次确认清空本地数据。
7. **嵌入刷题模块（与 FSRS / 错题图谱 / 计划 / 源码攻坚 / 知识文库打通）**：
   - 343 道原创嵌入式核心知识题库（`./src/data/examBank/`），覆盖 8 大章节、L1–L4 难度、均衡 A/B/C/D 选项；
   - 支持 JSON 与 Markdown 题库导入（`./src/lib/examImporter.ts` + `./docs/templates/`），导入后与内置题同等参与调度；
   - 三模式（每日一练、章节练习、限时模拟考试与逐题解析），机器即时判卷零 token，高置信盲区置顶提醒；
   - 答错 Again / 答对 Good / 答对且快(<15s) Easy 写入 `review_log`，实时更新能力维度，次日计划自动推演到期复习题与薄弱知识点新题；
   - 错题自动进统一「错题图谱」（`./src/pages/BugGraphPage.tsx`），命中用户工程代码自动生成源码攻坚题（`./src/lib/drillGenerator.ts`），知识文库条目底部联动同知识点刷题。

---

## 三、关键文件路径索引
- 侧边栏与全局壳：`./src/components/layout/AppShell.tsx`、`./src/components/layout/CommandPalette.tsx`
- 核心状态：`./src/store/useAppStore.ts`
- FSRS 引擎：`./src/lib/fsrsEngine.ts`
- 动态计划与画像计算：`./src/lib/projectFactory.ts`
- 机器判卷与错误解析：`./src/lib/judge.ts`
- 专家路由与防幻觉三段输出：`./src/lib/expertRouter.ts`、`./src/lib/llm.ts`
- IDE 编辑器与串口面板：`./src/components/ide/CodeWorkspace.tsx`、`./src/components/ide/BottomTerminalPanel.tsx`
- Rust 原生后端：`./src-tauri/src/lib.rs`、`./src-tauri/src/http_client.rs`、`./src-tauri/Cargo.toml`
- 交付与许可文档：`./DELIVERY.md`、`./THIRD_PARTY_NOTICES.md`、`./docs/learning-notes.md`、`./docs/design-system.md`

---

## 四、单文件 `.exe` 打包与本地工具链说明
- **本地隔离 Rust 工具链**：可隔离安装在本仓库 `./.rust-tmp`（配合本地 MinGW / LLVM-MinGW 工具链通过环境变量注入 `PATH`，无需污染系统 PATH）。
- **单文件便携 `.exe` 编译步骤**：
  1. 先编 Tauri 主程序：`npm run tauri -- build --no-bundle`（设置 `RUSTUP_HOME=./.rust-tmp/.rustup`、`CARGO_HOME=./.rust-tmp/.cargo` 与工具链 `PATH`）；
  2. 再编自释放单文件外壳（内嵌 `embedded-mentor.exe` + `WebView2Loader.dll`，零第三方 DLL 依赖）：
     `rustc -O ./.rust-tmp/portable_launcher.rs -C link-arg=./.rust-tmp/icon.o -o ./release/EmbeddedMentor.exe`
- **当前最新成品**：
  - `./release/EmbeddedMentor.exe`（单文件便携版，可直接双击运行）
  - `./EmbeddedMentor-v2.4.8-源码与exe交付包.zip`（同时包含完整项目源码、题库导入模板、交付/版权说明与便携 exe）
- **开发结束清理临时工具链**：`Remove-Item -Recurse -Force "./.rust-tmp"`

---

## 五、后续可继续推进的方向
1. 接入真实本地硬件工程做真机编译、烧录与 COM 口实时串口流联调；
2. 如需比赛答辩，可基于 `./DELIVERY.md` 与 `./docs/learning-notes.md` 制作答辩 PPT 与 3 分钟录屏；
3. 确认全部迭代结束后删除 `./.rust-tmp` 释放磁盘空间。
