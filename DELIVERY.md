# 嵌入式项目陪跑导师 · 交付说明（DELIVERY）

> 版本：v2.4.8（修复 `--fresh` 隔离临时数据库与密钥会话，全程不读写正式 `app_state`，退出自动清理临时库）
> 日期：2026-12-26
> 交付依据：`./嵌入式项目陪跑导师-项目书.md`

---

## v2.4.8 `--fresh` 状态隔离修复明细

1. **`--fresh` 隔离临时 SQLite 数据库与内存密钥会话**（`./src-tauri/src/lib.rs`）：
   - 新增 `FreshSessionState`、`resolve_app_db_path` 与 `cleanup_fresh_db`：`--fresh` 启动时不再仅让 `load_app_state` 返回 `None`，而是将 `save_app_state` / `load_app_state` / `clear_app_state` 全部路由到隔离的临时数据库 `%TEMP%/embedded_mentor_fresh_<pid>.db`，全程不读写正式 `embedded_mentor.db`；
   - `--fresh` 模式下 API Key 读写（`set_provider_key` / `has_provider_key` / `delete_provider_key` / `llm_test_connection` / `llm_chat_stream`）同步隔离至进程内存 `HashMap`，不触碰正式 Windows 凭据管理器；
   - 在 `tauri::RunEvent::Exit` 自动清理临时数据库文件及其 `-wal` / `-shm` 伴随文件；
   - 实机自检 `--self-test-io` 新增 **IO-7** 验证 `--fresh` 隔离读写、退出清理与正式库零覆盖，并新增静态契约校验 `./scripts/verify-fresh-isolation-v248.mjs`。
2. **版本号递增至 `v2.4.8`**：同步更新 `package.json`、`src/store/useAppStore.ts`、`src/components/layout/AppShell.tsx`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/http_client.rs` 与便携壳运行目录 `runtime_v248`。

---

## v2.4.7 双向一致性断点修复明细（全部完整保留）

1. **`dp-task-<taskId>` 完成态以 `ProjectTask.status` 为唯一真相源**（`./src/lib/projectFactory.ts`、`./src/store/useAppStore.ts`）：
   - `buildDynamicDailyPlan` 保留「已完成且存在未删除 `planItemOverrides`」的项目任务条目，避免今日驾驶勾选后点击「重算」条目消失无法取消；且所有 `dp-task-*` 条目的 `completed` 字段强制以 `ProjectTask.status === "done"` 为唯一真相源，不被陈旧 override 覆盖。
   - `toggleTaskStatus` 在切换任务状态时同步写入对应 `planItemOverrides["dp-task-<taskId>"].completed`，确保：
     - 今日驾驶勾选 M1 → 进度 33% → 点重算条目仍在且已勾选 → 项目陪跑页取消该任务 → 今日驾驶条目未勾选、进度回 0%；
     - 反向在项目陪跑页勾选任务，今日驾驶立即同步显示已勾选。
   - 新增专项验收脚本 `./scripts/verify-plan-task-truth-v247.mjs` 完整覆盖上述正向与反向闭环。
2. **版本号递增至 `v2.4.7`**：同步更新 `package.json`、`src/store/useAppStore.ts`、`src/components/layout/AppShell.tsx`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/http_client.rs` 与便携壳运行目录 `runtime_v247`。

---

## v2.4.6 闭环断点修复明细（全部完整保留）

1. **今日驾驶每日计划项目任务条目与里程碑双向同步**（`./src/store/useAppStore.ts`）：
   - `toggleDailyPlanItem` 识别 `dp-task-<taskId>` 格式的项目任务条目：勾选时同步将底层 `ProjectTask.status` 置为 `done` 并调用 `syncMilestonesFromTasks` 即时推进里程碑进度；取消勾选时同步将底层 `ProjectTask.status` 回退为 `in_progress` 并调用 `syncMilestonesFromTasks` 同步回退里程碑状态。
   - 保持该条目留在今日计划列表内（带完成态标记），支持在今日驾驶直接勾选与取消勾选；非项目任务条目（自定义计划 / FSRS 复习等）不受影响。
   - 新增专项验收脚本 `./scripts/verify-plan-milestone-v246.mjs` 验证模板项目在今日驾驶勾完 M1 计划条目立即变为 `33%` 且 M2 变为 `in_progress`、取消勾选立即回退 `0%` 且 M2 回退 `todo`。
2. **版本号递增至 `v2.4.6`**：同步更新 `package.json`、`src/store/useAppStore.ts`、`src/components/layout/AppShell.tsx`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/http_client.rs` 与便携壳运行目录 `runtime_v246`。

---

## v2.4.5 四项体验整改明细（全部完整保留）

1. **单对话框专家自动路由**（`./src/lib/expertRouter.ts`、`./src/pages/ExpertsPage.tsx`、`./src/lib/llm.ts`）：
   - 合并四专家为统一单对话框，默认开启「自动路由」，按问题内容语义自动分派至「硬件专家 / 固件专家 / Linux-ROS 专家 / 测试验证专家」；
   - 每条专家回复明确标注专家徽标、路由方式（自动路由 / `@` 指定 / 手动锁定）与实际调用模型；
   - 保留 `@硬件` / `@固件` / `@Linux` / `@测试` 单次显式点名（最高优先级）与手动锁定切换；每专家模型覆盖配置（`expertModelOverrides`）继续生效；离线降级回答也按四专家给出差异化工程视角与验证手段。
2. **每日计划与里程碑/任务全自定义**（`./src/lib/projectFactory.ts`、`./src/store/useAppStore.ts`、`./src/pages/DashboardPage.tsx`、`./src/pages/WorkbenchPage.tsx`）：
   - 「今日驾驶 → 今日计划」支持新增自定义条目、行内编辑标题与预计时长、置顶/取消置顶、删除；点击「重算今日计划」或调整每日时长上限时，手动自定义条目与编辑/置顶状态完整保留不被冲掉；
   - 「项目陪跑 → 任务与复盘」支持里程碑新增/编辑/删除、任务编辑/删除，以及新增手动任务时自由选择所属里程碑。
3. **模板内容明确标注「模板建议」、可跳过模板生成、里程碑自动推进**（`./src/components/onboarding/CreateProjectWizard.tsx`、`./src/lib/projectFactory.ts`、`./src/store/useAppStore.ts`、`./src/pages/DashboardPage.tsx`、`./src/pages/WorkbenchPage.tsx`）：
   - 模板生成的里程碑、任务与每日计划条目全部打标 `isTemplate: true` 并在界面显式展示「模板建议」徽标；
   - 创建项目向导新增「按工程类型生成初始里程碑与模板任务建议（可后续随时编辑删除）」勾选项，取消勾选即跳过模板生成创建纯空白工程；
   - `syncMilestonesFromTasks` 在任务勾选/增删改时自动推进里程碑状态（如勾完 M1 全部任务，M1 自动变为 `done`、M2 变为 `in_progress`，3 阶段里程碑进度即时推进为 `33%`）。
4. **带 Key 自定义供应商自动升主与专家页无 Key 回退**（`./src/store/useAppStore.ts`、`./src/lib/expertRouter.ts`、`./src/pages/SettingsPage.tsx`、`./src/pages/ExpertsPage.tsx`、`./src/components/layout/AppShell.tsx`）：
   - 添加带 API Key 的自定义供应商（或为已有供应商保存 Key）时，若当前主供应商无 Key，自动将其升为主供应商；
   - 专家页与侧边栏通过 `resolveEffectiveProvider` 解析模型：优先单专家覆盖（需有 Key）→ 当前主供应商（需有 Key）→ 自动回退至任意已配置 Key 的供应商，添加带 Key 供应商后专家页直接在线。

---

## v2.4.4 整改明细（2 项 P0 + 9 项 P1，全部完整保留）

### P0 必须修（保存闭环）
1. **修复 Monaco `Ctrl+S` 陈旧闭包**（`./src/lib/editorSaveController.ts`、`./src/components/ide/CodeWorkspace.tsx`）：
   - `onMount` 仅绑定一次快捷键，现改由 `saveCurrentRef` / `tabsRef` / `activeTabPathRef` 始终读取最新标签与内容；仅对实际写入成功的快照更新 `savedContent`，保存失败严格保留 `dirty` 标记不清除。
2. **编译与烧录前自动保存全部 dirty 文件**（`./src/pages/WorkbenchPage.tsx`、`./src/components/ide/CodeWorkspace.tsx`）：
   - 通过 `CodeWorkspaceHandle.saveAllDirty()` 在执行构建/烧录前批量保存全部未保存文件；任意文件保存失败或工程尚未落盘立即中止命令并在构建面板列出失败明细。

### P1 必须修（持久化、防误覆盖、密钥安全、串口、PDF、构建）
3. **未落盘草稿持久化与未保存保护**（`./src/store/useAppStore.ts`、`./src/components/ide/CodeWorkspace.tsx`）：
   - 新增 `draftFiles` 写入本地 SQLite，未落盘草稿在切页、切项目、重启后自动恢复；关闭 dirty 标签与刷新文件树前弹出确认框（支持「保存并继续 / 放弃修改 / 取消」）。
4. **绑定目录覆盖冲突二次确认**（`./src-tauri/src/lib.rs` `check_workspace_conflicts`、`./src/components/ide/CodeWorkspace.tsx`）：
   - 绑定目录前先检测目标目录同名文件，有冲突时列出清单弹窗确认（默认推荐「保留已有文件并绑定」，亦可选「确认覆盖上述文件」或「取消」），严禁静默覆盖。
5. **导入已有工程路径强校验**（`./src-tauri/src/lib.rs` `detect_hardware_project`、`./src/components/onboarding/CreateProjectWizard.tsx`）：
   - 导入模式目录必填（不可仅填项目名绕过），路径不存在直接报错并严禁自动创建目录。
6. **移除前端明文 API Key 读取 + 收紧 CSP + 全字段防泄漏**（`./src-tauri/src/lib.rs`、`./src-tauri/tauri.conf.json`、`./src/lib/tauriBridge.ts`、`./src/store/useAppStore.ts`、`./src/pages/SettingsPage.tsx`）：
   - 删除 `get_provider_key` 命令与 `nativeGetProviderKey`，后端仅暴露布尔 `has_provider_key`；
   - `tauri.conf.json` 收紧 `csp`（限制 `connect-src 'self' ipc: ...` 阻断前端外连）；
   - 名称 / 模型名 / Base URL / 报错信息 / 历史脏数据全字段防 Key 明文显示与持久化；脱敏文案统一只显示「已保存」（无前后缀）；自定义供应商模型名为空直接报错，不再默认 `gpt-4o-mini`。
7. **串口重连防竞态与多字节拆包解码**（`./src-tauri/src/lib.rs`）：
   - `SerialState` 引入递增连接代次 `AtomicU64` 并在重连/关闭前 `join` 旧读线程；新增 `decode_stream_chunk` 处理跨分片多字节 UTF-8 / GBK 字符，逐字节拆包零乱码。
8. **PDF 导入总页数/范围/截断警告与去重**（`./src/lib/pdfImporter.ts`、`./src/pages/KnowledgePage.tsx`、`./src/store/useAppStore.ts`）：
   - 支持界面配置页码范围（单批最多 80 页）与「继续导入下一批」按钮，明确显示全书总页数、实际导入范围、跳过空白页数、截断警告与重复导入去重统计。
9. **本地知识索引状态刷新与统一版本口径**（`./src/store/useAppStore.ts`、`./src/pages/KnowledgePage.tsx`、`./src/pages/SettingsPage.tsx`）：
   - 移除仅改时间戳与假版本号 `"2026.12.2"` 的伪同步，更名为「本地索引状态 / 刷新本地索引」，实际合并最新内置条目并去重，统一版本号口径为 `v2.4.4`。
10. **全部异步操作补齐 `try/catch/finally`**（`ExpertsPage`、`WorkbenchPage`、`SettingsPage`、`CreateProjectWizard`、`CodeWorkspace`、`BottomTerminalPanel`、`ExamPage`）：
    - 任意异步异常均展示可读错误并保证 `sending` / `isBuilding` / `testingId` / `serialBusy` / `creating` 等状态恢复。
11. **异步流式构建/烧录 + 超时/取消 + Keil 真文件名 + CMake 引导**（`./src-tauri/src/lib.rs`、`./src/lib/tauriBridge.ts`、`./src/pages/WorkbenchPage.tsx`）：
    - `run_hardware_command` 改为异步线程 + `hw-cmd-output` 实时回传输出 + 180 秒超时 + 「取消」按钮调用 `cancel_hardware_command` 清理进程树；
    - Keil 自动识别实际 `.uvprojx` 文件名；CMake 缺失 `build` 目录时给出 `cmake -S . -B build` 配置引导。

---

## 四类验证证据分级台账（v2.4.8）

> 本台账严格区分「exe 实机自检」「Node 自动化脚本」「人工 GUI 复核」与「真硬件环境边界」，禁止混为一谈。

### 一、exe 实机自检证据（Windows 桌面便携版 `release/EmbeddedMentor.exe` 实测）
执行命令：`.\release\EmbeddedMentor.exe --self-test-io`（退出码 `0`）
```text
=== v2.4.8 PORTABLE --self-test-io EXIT: 0 ===
[PASS IO-1] 文件落盘/读写/不存在目录友好报错与补救校验通过 (<TEMP>/embedded_mentor_selftest/new_stm32_proj)
[PASS IO-2] Rust WinHTTP 后端直连测试(200/401) + 真 SSE 分片流式对话(2片, 42tok) 通过
[PASS IO-3] Windows 凭据管理器 (keyring) 写入/布尔查询/删除闭环通过（无前端明文接口）
[PASS IO-4] 题库读取 / PDF 二进制读取 / 数据导出 / 绑定目录覆盖冲突检测通过
[PASS IO-5] 系统串口枚举(2) + 逐字节拆包中文 UTF-8 解码零乱码通过
[PASS IO-6] 不存在目录拦截/Keil真文件名/实时流式输出/CMake缺build引导/超时中止全部通过
[PASS IO-7] --fresh 隔离临时数据库读写/退出清理与正式 app_state 零覆盖闭环通过
=== ALL REAL EXE IO SELF-TESTS PASSED ===
```
另已完成真实 `EmbeddedMentor.exe` GUI 三阶段闭环验收：正常启动添加自定义供应商并创建项目 → 优雅退出 → `--fresh` 启动确认干净欢迎态并导入 `LED_Flow`（临时库在运行期创建、退出后自动清理）→ 再次正常启动，原供应商与原项目完好无损且零 `LED_Flow` 串入。

### 二、Node 自动化脚本与构建证据（全部 `exit 0`）
| 校验命令 | 覆盖范围 | 结果 |
| --- | --- | --- |
| `npm run build` | TypeScript 严格类型检查 + Vite 生产打包（`dist/`） | **PASS (`exit 0`)** |
| `node scripts/verify-exam-bank.mjs` | 343 题完整性、8 章覆盖、四选项 24.49%–25.36%、反 4 题块校验 | **PASS (`exit 0`)** |
| `node scripts/verify-exam-e2e.mjs` | 无项目直刷建卡/画像/次日计划、模考、源码攻坚联动、导入题 ≥30% 配额、RAG 阈值 | **PASS (`exit 0`)** |
| `node scripts/verify-adversarial-v241.mjs` | 判卷防假 PASS、FSRS 连 Again 20 次与损坏卡修复、RAG 同义词、BOM 导入、器件推荐词边界、`hydrate` 迁移 | **PASS (`exit 0`)** |
| `node scripts/verify-real-io-v243.mjs` | 全仓 0 前端 `fetch`、自定义供应商防泄漏、真实 PDF 解析、未选目录草稿态 | **PASS (`exit 0`)** |
| `node scripts/verify-save-and-security-v244.mjs` | Monaco `Ctrl+S` ref 闭环、编译前批量自动保存、草稿持久化重启恢复、前端无 `get_provider_key`、CSP 收紧、空模型报错、全字段防 Key 泄漏与脏数据清洗、3 页 PDF 范围/截断/去重/续导、本地索引状态刷新统一 `v2.4.8` | **PASS (`exit 0`)** |
| `node scripts/verify-ux-v245.mjs` | 单对话框连问硬件/固件/Linux-ROS/测试自动路由与 `@` 指定/锁定/视角切换、每日计划自定义/编辑/置顶/重算保留、模板建议标注/跳过模板/勾完 M1 里程碑自动推进 33%、里程碑与任务 CRUD、带 Key 自定义供应商自动升主与专家页无 Key 回退 | **PASS (`exit 0`)** |
| `node scripts/verify-plan-milestone-v246.mjs` | 新建模板项目在今日驾驶勾选 `dp-task-<taskId>` 同步置 `ProjectTask` 为 `done` 并推进里程碑至 33% / M2 `in_progress`，取消勾选回退 `in_progress` 与进度 0%，自定义计划勾选不误推里程碑 | **PASS (`exit 0`)** |
| `node scripts/verify-plan-task-truth-v247.mjs` | `dp-task-<taskId>` 以 `ProjectTask.status` 为唯一真相源：今日驾驶勾选 M1 → 进度 33% → 重算后条目仍在且已勾选 → 项目陪跑页取消任务 → 今日驾驶未勾选且进度 0%；反向在项目陪跑页勾选任务，今日驾驶同步显示已勾选 | **PASS (`exit 0`)** |
| `node scripts/verify-fresh-isolation-v248.mjs` | 校验 `v2.4.8` 版本口径与 Rust `--fresh` 隔离临时库/密钥会话、退出清理及 IO-7 契约 | **PASS (`exit 0`)** |
| `npm run tauri -- build --no-bundle` + 便携壳编译 | 生成内嵌前端的 `embedded-mentor.exe` 与单文件 `./release/EmbeddedMentor.exe`（20.58 MB / 21,583,872 字节） | **PASS (`exit 0`)** |

### 三、人工 GUI 复核清单（需用户在 Windows 桌面双击 `EmbeddedMentor.exe` 目视确认）
1. **单对话框专家自动路由复核**：进入「专家对话」，在同一个对话框内依次发问硬件（I2C 上拉/电平转换）、固件（STM32 DMA HardFault）、测试（边界用例与机器判卷）三类问题，确认回复气泡徽标自动切换且支持 `@` 快捷点名与手动锁定。
2. **自定义计划与里程碑复核**：在「今日驾驶」添加自定义计划条目、编辑时长、置顶后点击「重算今日计划」，确认自定义条目不被冲掉；在「项目陪跑 → 任务与复盘」勾选 M1 任务确认里程碑进度自动推进至 33%，测试新增/编辑/删除里程碑与任务，并在新建向导测试「跳过模板生成」。
3. **真实密钥与自动升主复核**：在「系统设置 → 模型供应商」直接添加带真实 API Key 的自定义供应商，确认自动设为主供应商、点击「测试连接」返回 200 OK，切到「专家对话」直接在线并流式回复。
4. **编辑器保存与弹窗交互复核**：在真实目录工程验证 `Ctrl+S` 切换多文件保存、未保存直接点击「编译」自动落盘与「取消」中止命令、绑定目录覆盖冲突确认弹窗。

### 四、真硬件环境边界（未在无板卡环境中宣称通过）
1. **真实开发板串口收发与烧录**：本机已完成 `serialport::available_ports()` 物理串口枚举（2 端口）及拆包解码自检；实际 STM32/ESP32/RK 开发板的高波特率实时串口数据流、ST-Link/J-Link/OpenOCD/idf.py/Keil UV4 烧录需在已接板卡且安装对应工具链的电脑上联调。
2. **无真硬件工具链**：构建命令真实走 `cmd /C` 执行并回传实时输出；若目标机未安装 `cmake` / `arm-none-eabi-gcc` / `pio` / `idf.py` / `UV4.exe`，面板会如实展示系统报错与配置引导。

---

## 零、v2.4.2 UI 收尾与交付清理记录

1. **侧边栏统一四字命名 + 三组分组**（`./src/components/layout/AppShell.tsx`、`./src/components/layout/CommandPalette.tsx` 及全部 9 个页面）：
   - **陪跑组**：`今日驾驶`、`项目陪跑`、`专家对话`
   - **成长组**：`嵌入刷题`、`能力攻坚`、`错题图谱`
   - **资料组**：`知识文库`、`器件仓库`、`系统设置`
   - 分组标题采用克制的小字灰色样式不抢主视觉；页面内 `h1` 标题、`Ctrl+K` 命令面板、按钮入口与每日计划文案全部同步更新，全仓界面零旧名残留。
2. **全界面去除「软考」「考证」字样**：
   - 将刷题功能明确定位为产品自带嵌入式学习能力，界面文案与内置题干彻底移除「软考」「考证」字样；
   - 题库编写依据、公开大纲参考与开源结构借鉴声明统一保留在本文档（`./DELIVERY.md`）与 `./THIRD_PARTY_NOTICES.md` 中。
3. **清理三个收尾项**：
   - `./PROJECT_MEMORY.md` 移除个人本机绝对路径，全面改为仓库相对路径，确保交付包不含个人电脑路径；
   - 知识文库手册索引（`./src/data/seedData.ts`）从单一板卡定制扩展为常见芯片示例索引（STM32 / ESP32 / RP2040 / GD32 / 嵌入式 Linux 单板机通用示例索引），并移除 `Linux/RK3568` 定制标签；
   - 创建项目向导（`./src/components/onboarding/CreateProjectWizard.tsx`）与工程自动识别（`./src/lib/tauriBridge.ts`、`./src-tauri/src/lib.rs`）彻底移除默认 `COM3`/`COM4`，改为空值与「留空自动检测」占位提示。
4. **版本号递增至 `2.4.2`**：同步更新 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、侧边栏版本号与知识库版本号，重新构建前端、验证脚本、便携单文件 `EmbeddedMentor.exe` 与一体化交付包 `./EmbeddedMentor-v2.4.2-源码与exe交付包.zip`。

---

## 一、v2.4.1 深度测试整改记录（2 个严重 Bug + 7 项对抗问题 + 2 项数据/文档清雷）

1. **【严重 Bug 修复】`judgeSerialLog` 假 PASS**（`./src/lib/judge.ts`、`./src/pages/WorkbenchPage.tsx`、`./src/components/ide/BottomTerminalPanel.tsx`）：
   - **根因**：原实现将期望验收串直接传给 `new RegExp`，默认 `[VERIFY_PASS]` 的方括号被解析为字符类，导致 `"hello world"`、`"tick 123"` 与乱码全部假 PASS。
   - **整改**：默认切换为**字面量精确匹配**（全量转义正则元字符），并在工作台判卷栏提供独立的「正则模式」开关（默认关闭）。
2. **【严重 Bug 修复】FSRS 连评 `Again` 归零崩溃与损坏卡降级**（`./src/lib/fsrsEngine.ts`）：
   - **根因**：`stability` 经 `toFixed(2)` 四舍五入为 `0` 后，连评 6 次 `Again` 触发 `ts-fsrs` `FSRSValidationError`。
   - **整改**：已练卡片严格钳制 `stability >= 0.01`（保留 4 位小数）且 `difficulty ∈ [1, 10]`；新增 `sanitizeFsrsCardState` 对 `NaN`/非法日期/非法状态卡自动安全降级为新卡，实测新卡与成熟卡连评 `Again` 20 次零崩溃。
3. **【判卷抗误判增强】**（`./src/lib/judge.ts`）：
   - 新增编译/链接错误签名（`error:` / `fatal error:` / `undefined reference`），与 PASS 标志共存时严格判 `FAIL`；
   - `watchdog` 规则限定需含 `reset / timeout / triggered / bark / bite / IWDGRSTF` 等故障上下文，正常初始化/喂狗日志不再误判；
   - 逐行过滤明确否定句（`no HardFault`、`0 errors`、`未发生崩溃`），不误报 `FAIL`。
4. **【RAG 混合检索与同义词加固】**（`./src/lib/rag.ts`、`./src/lib/llm.ts`）：
   - 向量维度升级至 **1024 维**，移除零词元命中时的纯哈希碰撞兜底；
   - 新增中文短语级同义词扩展（补齐「优先级反转」「直接存储器访问」「直接内存访问」等术语）；
   - 先剥离高频泛元词（`文档/索引/基础/教程/芯片/手册` 等）再切分双字词，彻底杜绝「文档索引基础教程」绕过门控；ASCII 标签采用词边界匹配（`"ST"` 不再误命中 `"STM9999"`）；校验 `topK <= 0` 返回空数组；专家引用阈值提升至 `>= 2.0`。
5. **【题库导入器边界加固】**（`./src/lib/examImporter.ts`）：
   - 自动剥离 UTF-8 BOM（兼容 Windows 记事本保存的 JSON/Markdown）；
   - 同批次内重复题干自动去重并输出 `warnings`，重复 ID 自动重命名并告警；
   - 修复 `normalizeAnswer` 优先剥离 `Answer:` / `正确答案：` 等前缀再取独立选项字母（`"Answer: B"` 正确解析为 `"B"`）。
6. **【真实源码出题器防除零与正则安全】**（`./src/lib/drillGenerator.ts`）：
   - 对 `baud <= 0` 或非有限值兜底 `115200`（杜绝 `Infinity` 题面）；
   - 对 `printf` 字面量及首词全量正则转义，并用 `ensureValidRegexPattern` 保证每条 `expectedPattern` 100% 合法可编译。
7. **【知识库联动去硬塞】**（`./src/lib/examScheduler.ts`）：
   - `matchQuestionsForKnowledgeDoc` 移除无相关性时的前 3 题硬塞兜底，无关个人笔记条目返回空数组。
8. **【器件仓推荐器词边界与输入校验】**（`./src/lib/recommender.ts`、`./src/store/useAppStore.ts`）：
   - Linux 平台识别改用完整词边界并显式排除 `SPI` 器件与 `Raspberry Pi Pico / RP2040`；
   - 过滤空型号并对超长型号安全截断（`<= 48` 字符展示 / `<= 120` 字符入库）。
9. **【题库答案均衡与反排除法洗牌】**（`./src/data/examBank/chapters.ts`、`./scripts/verify-exam-bank.mjs`）：
   - 改为 12 题大均衡袋（3A/3B/3C/3D）+ SplitMix32 确定性洗牌 + 整章随机循环偏移，既打破“每 4 题内排除前 3 题猜第 4 题”的规律，又保证全库与各章 A/B/C/D 严格维持在 25%（±1% 内）；
   - `verify-exam-bank.mjs` 升级为直接校验运行时分布与 4 题块打散度。
10. **【`hydrate` 版本迁移与出厂零假值】**（`./src/store/useAppStore.ts`、`./src/data/seedData.ts`、`./src/lib/projectFactory.ts`）：
    - 引入 `schemaVersion = 241`，升级旧版持久化数据时自动清理遗留 `isSample` / `proj-cart` / `proj-demo` 示例工程及其关联记录，并经 `sanitizeFsrsCardState` 校验所有 FSRS 卡片；
    - 清除硬编码假同步时间 `kbLastSyncAt`（初始为空，界面显示「内置离线快照」）与硬编码预置 `COM3`（初始为空，由实机枚举选择）；
    - 新建项目未练习卡片（`reps === 0`）不计入能力维度均分，维持真实「未测评」态直到产生首次有效证据。
11. **【文档清雷与版本统一】**（`DELIVERY.md`、`THIRD_PARTY_NOTICES.md`、`package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`）：
    - 统一版本号为 **`2.4.1`**；删除过时的个人样本工程与已移除功能描述；改用相对路径；`THIRD_PARTY_NOTICES.md` 补全全部直接依赖。

---

## 二、嵌入刷题模块：题源、版权合规与系统咬合说明

### 1. 题库来源与版权红线处理
- **主力原创题库（343 题）**：依据软考「嵌入式系统设计师」公开考试大纲 8 大核心章节（计算机组成与体系结构 42 题、嵌入式硬件与数字/模拟电路 42 题、ARM/MCU 架构与外设驱动 46 题、嵌入式实时操作系统 RTOS 44 题、嵌入式总线与通信协议 44 题、嵌入式 Linux 与设备驱动 40 题、嵌入式 C/软件工程与可靠性安全 44 题、实时系统性能计算与综合应用 41 题）**逐题原创编写**（`./src/data/examBank/`），每题含题干、四选项、答案、解析、知识点标签、六维能力映射与 L1–L4 难度分层，**严禁且零搬运历年真题或教材原文**。
- **开源结构参考（只学结构不抄内容）**：已在 `./THIRD_PARTY_NOTICES.md` 第 5 节明确声明参考 `AndruGuo/RuanKaoTiKu`（知识点标签+分层+解析结构）、`novadusk/EmbedHub`（Markdown 题库导入格式）、`ruankaodaren/ruankao`（科目章节组织方式），零题面内容搬运。
- **用户自定义导入（JSON & Markdown）**：支持通过 `./src/lib/examImporter.ts` 导入本地 `.md` / `.json` 文件或粘贴文本，附完整格式说明与可下载模板（`./docs/templates/sample-questions.md`、`./docs/templates/sample-questions.json`）。导入题目持久化于本机，与内置 343 题同等参与 FSRS 调度、每日一练（保底 ≥30% 配额交错抽取）、章节练习与模拟考试。

### 2. 三大刷题模式与与现有系统咬合
- **每日一练**：按「高置信盲区错题 → FSRS 到期知识点题 → 薄弱知识点新题与导入新题（≥30% 保底）交错 → 跨章节均衡新题」组卷，每题显式标注调度来历；
- **章节练习**：8 大大纲章节 + 用户自定义章节，支持 L1–L4 难度与未做/错题/仅导入题筛选；
- **模拟考试**：75 题/150 分钟、25 题/45 分钟、10 题/15 分钟三档限时考场，自动判分（75 分制 / 45 分及格线 + 章节得分率）与逐题完整解析；
- **FSRS / 画像 / 错题图谱 / 源码攻坚 / 知识库全打通**：
  - 答题即时机器判卷（零 Token）：答错 `Again`、答对 `Good`、答对且 `<15s` 评 `Easy`，写入 `review_log`（`source: "exam"`）实时更新能力维度，全新无项目用户亦可直刷建卡并在「今日驾驶」查看今日/次日到期复习计划；
  - 答题前勾选「我有把握」却答错自动记为**高置信盲区**，在刷题页顶部、统一「错题图谱」（`./src/pages/BugGraphPage.tsx`）与每日计划三重置顶；
  - 答错知识点若命中用户工程真实源码（DMA/UART/I2C/SPI/TIM/RTOS/IRQ/Linux-ROS），自动生成基于真实源码文件的代码攻坚题（`./src/lib/drillGenerator.ts`）；
  - 知识文库每条文档底部自动匹配相关嵌入式学习题（无关条目不硬塞），支持页内直接作答写入 FSRS。

---

## 三、核心产品架构概览（干净出厂 + 硬件证据闭环）

1. **真 IDE 项目陪跑**（`./src/pages/WorkbenchPage.tsx`、`./src/components/ide/`）：Rust 原生工程识别与文件夹选择、本地离线 Monaco 多标签编辑器（编译器 `文件:行:列` 点击跳转）、`serialport-rs` 真实串口监视器、高风险烧录二次确认闸门与审计日志、字面量/正则可选的机器判卷引擎与 Cortex-M `CFSR/HFSR/BFAR` 位域解码。
2. **开源知识库与本地 PDF 索引**（`./src/data/openSourceKnowledge.json`、`./src/lib/rag.ts`、`./src/lib/pdfImporter.ts`）：
   - 可打包原文（Apache-2.0 / MIT / CC-BY-4.0）：ESP-IDF、Zephyr、FreeRTOS、RT-Thread、LVGL、ROS 2、ARM CMSIS_5；
   - 仅索引不打包原文（GPL / LGPL / 厂商版权）：Linux Kernel、Arduino Core 及主流芯片厂商手册官方入口；
   - 支持本机 PDF 手册按页切分索引（`pdfjs-dist`），本地 BM25 + 1024 维向量混合检索，四专家回答末尾固定三段：**【结论】/【依据出处】/【验证方法】**，无依据明确声明「知识库无此依据，以下为推测」。
3. **CC Switch 式模型管理与密钥安全**（`./src/pages/SettingsPage.tsx`、`./src-tauri/src/lib.rs`）：支持 DeepSeek/通义千问/智谱/Kimi/OpenAI/Anthropic/Ollama 及自定义供应商，桌面端通过 Windows 凭据管理器（`keyring`）安全存取 API Key，业务数据使用本地 SQLite（`rusqlite`）持久化，支持一键导出成长报告（`.md`）、图谱（`.json`）、器件仓（`.csv`）及二次确认清空本地数据。

---

## 四、如何运行与构建

### 1. 直接双击运行便携 Windows 应用
- 交付包根目录：`./EmbeddedMentor.exe`（免安装单文件，内嵌 `embedded-mentor.exe` 与 `WebView2Loader.dll`，断网可用）
- 仓库输出路径：`./release/EmbeddedMentor.exe`

### 2. 从源码本地运行与构建
```powershell
npm install
npm run dev       # 本地预览 http://localhost:1420
npm run build     # TypeScript 严格检查 + Vite 生产构建
npm run tauri -- build --no-bundle  # 构建 Windows 原生桌面程序
```

### 3. 自动化验收与对抗测试脚本
```powershell
node scripts/verify-exam-bank.mjs              # 题库 343 题完整性、四选项均衡与反 4 题块校验
node scripts/verify-exam-e2e.mjs               # 验收 A/B/C、导入题保底配额、RAG 阈值与知识库联动
node scripts/verify-adversarial-v241.mjs       # 深度测试报告全部 11 项对抗与边界回归测试
node scripts/verify-real-io-v243.mjs           # 零前端 fetch、自定义供应商防泄漏、真实 PDF 解析与草稿态校验
node scripts/verify-save-and-security-v244.mjs # v2.4.4 保存闭环、草稿持久化、无明文 Key、CSP、多页 PDF 与索引口径校验
node scripts/verify-ux-v245.mjs                # v2.4.5 单对话框自动路由、自定义计划/里程碑、模板标注与自动推进、供应商自动升主与回退校验
.\release\EmbeddedMentor.exe --self-test-io    # 便携 exe 实机全链路真 IO 自检（文件/WinHTTP/SSE/凭据/冲突/拆包/流式命令/超时）
```

---

## 五、自测验证记录与已知限制

### 交付产物（v2.4.5）
- 便携单文件桌面程序：`./release/EmbeddedMentor.exe`（20.55 MB，完整内嵌离线前端与工作器）
- 源码与 exe 一体化交付包：`./EmbeddedMentor-v2.4.5-源码与exe交付包.zip`（含 `EmbeddedMentor.exe`、`./source/`、`./templates/` 与合规文档，出厂干净、零真实 Key、零个人电脑路径）。

### 已知限制
1. **真机硬件闭环联调**：应用已具备真实串口读写、工程识别与机器判卷引擎，具体板卡的实测编译与烧录需本机已安装对应工具链（如 `arm-none-eabi-gcc`/`cmake`/`pio`/`idf.py`）并接入硬件开发板。
2. **Windows SmartScreen 提示**：自编译 `.exe` 未做商业 EV 代码签名，首次双击若触发系统提示，点击「更多信息 → 仍要运行」即可。
3. **知识库在线同步**：当前默认内置离线开源文档快照，可随时通过本地导入 PDF 手册或 Markdown 笔记扩充个人知识层。
