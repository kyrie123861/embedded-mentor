# 嵌入式项目陪跑导师 · 交付说明（DELIVERY）

> 版本：v2.2（FSRS 间隔重复调度融合 + 干净出厂单文件版）
> 日期：2026-12-25
> 交付依据：[嵌入式项目陪跑导师-项目书.md](file:///D:/Projects/Embedded/嵌入式项目陪跑导师-项目书.md)

---

## 〇、v2.2 FSRS 调度融合、干净出厂与竞品对标说明

### 1. FSRS 间隔重复调度融合方式与数据流（基于 `ts-fsrs` MIT 库）
- **卡片挂载**：每个 `KnowledgeNode` 均挂载真实 `ts-fsrs` 卡片状态（`stability` / `difficulty` / `reps` / `lapses` / `lastReview` / `dueDate` / `state`），并在本地状态中持久化 `reviewLogs`（`review_log` 表结构）。
- **机器判卷优先的评分闭环**：
  - 工作台串口日志判定 **FAIL** 并沉淀 Bug → 归因知识点自动调用 `ts-fsrs` 评 **`Again`**（到期日提前、保持率下降）；
  - 工作台串口日志判定 **PASS** 或 Bug 标记已解决 → 涉及知识点自动评 **`Good`**（稳定度与复习间隔拉长）；
  - 能力画像攻坚练习答错评 **`Again`**、答对评 **`Good`**、答对且用时 `< 20s` 评 **`Easy`**；
  - 专家对话点击「确认理解」→ 关联知识点评 **`Good`**；
  - 每次评分均落盘 `review_log`。
- **数据流**：`硬件日志 / 练习 / 专家确认` → `ts-fsrs repeat()` 更新卡片与 `review_log` →
  1. **能力画像**：维度分 = 该维度知识卡平均保持率（`get_retrievability` 0–100%，无卡片维度显示「未测评」），支持点击维度查看每张卡的稳定度、难度、到期日与复习历史；
  2. **每日计划**：`高置信盲区 + FSRS 到期复习（dueDate <= 今天，按保持率升序）+ 里程碑任务`，支持配置总时长上限（默认 60 分钟，超限按优先级截断）。

### 2. 出厂零假数据设计
- 彻底移除全部个人预置项目、预置 Bug、预置器件、预置能力分数、预置计划与预置对话，仅保留公共产品资产（离线知识库种子与手册索引、模型供应商预设、崩溃签名库、能力摸底测评题库）；
- 首次启动进入**欢迎态驾驶舱**（一句产品定位 +「导入已有工程」「新建项目」「先逛逛」三入口）；
- 全部页面具备清晰空状态与下一步行动入口；能力画像初始为**未测评态**（引导 3 题摸底生成真实基线）；模型未配置时专家页展示配置引导，不假装可对话；设置页支持二次确认「清空全部本地数据」。

### 2. 竞品对标升级（借鉴了什么 vs 原创了什么）

| 对标产品 | 协议 | 借鉴的结构与机制（绝不抄代码/界面） | 本产品原创缝合与增强 |
|---|---|---|---|
| **Embedist** (`github.com/mandarwagh9/embedist`) | MIT | Tauri 2 真 IDE 骨架：文件树 + 本地离线 Monaco 多标签编辑器 + 底部串口监视器 + 编译/烧录工具栏 + 板卡上下文注入 | 将 IDE 编辑器错误行跳转（`文件:行:列`）与串口日志实时流直接打通至「机器判卷引擎」，并将当前编辑源码与构建输出自动注入四专家对话 |
| **Embedder**（商业产品） | 仅学机制 | 手册接地气、降低硬件参数幻觉：寄存器/时序/电气参数强制检索知识库并附出处，无依据明确承认 | 结合本地离线 BM25+标签强阈值检索，回答末尾强制固定三段输出：**【结论】/【依据出处】/【验证方法】**，未命中时明确声明「知识库无此依据，以下为推测」 |
| **DeepTutor** (`github.com/HKUDS/DeepTutor`) | Apache-2.0 | 记忆自动沉淀：每次故障问答、日志判定 FAIL、Bug 修复自动结构化沉淀入个人图谱，并反哺学习计划 | 首创「硬件真机报错 → Bug 图谱 → 六维能力画像 → 次日针对性补强计划」的闭环，配合「先逛后建」示例与真实数据彻底隔离机制 |

---

## 一、已完成里程碑与核心实现

### M-1 学习阶段（已落盘）
- 逐个研读附录 A 全部 14 个开源项目，沉淀 [docs/learning-notes.md](file:///D:/Projects/Embedded/docs/learning-notes.md)，明确每个项目的核心机制、借鉴边界、不借项与协议限制，并据此校准实现方案。
- 开源许可与原创边界声明已落盘至 [THIRD_PARTY_NOTICES.md](file:///D:/Projects/Embedded/THIRD_PARTY_NOTICES.md)（Lumen Study AGPL-3.0 与司南 MIT+NO CLAUDE 严格零代码复用）。

### M0 骨架与工程图纸风设计系统
- 依据 `UI UX Pro Max` + `Anthropic frontend-design` 产出 [docs/design-system.md](file:///D:/Projects/Embedded/docs/design-system.md) 与三层 CSS 变量令牌 [src/styles/tokens.css](file:///D:/Projects/Embedded/src/styles/tokens.css)。
- 实现**浅色纸面图纸 / 深色石墨图纸 / 跟随系统**全页面双主题无缝切换，零硬编码颜色。
- 实现 3 秒工程图纸式开场仪式（林纳斯式名言挂钩当日薄弱点、支持任意点击/按键跳过、设置页可开关）。
- 实现全局 `Ctrl+K` 命令面板（页面跳转、工程切换、Bug 定位、主题切换、计划重算）。
- 能力画像按 §4.2 统一采用**横向条形图（BarList）+ 历史趋势折线图**，不使用雷达图。

### M1 真对话、CC Switch 模型配置与本地持久化
- **CC Switch 式模型供应商设置**：内置 DeepSeek、通义千问、智谱、Kimi、OpenAI、Anthropic、Ollama 本地兜底 + 自定义供应商；支持 API Key 掩码显示、测试连接（含延迟与错误归因）、一键切换主供应商免重启、四专家独立模型覆盖、本月 Token 用量与预估花费审计。
- **密钥安全**：Tauri 桌面端通过 Rust `keyring`（`windows-native`）写入 **Windows 系统凭据管理器**，绝不明文落盘。
- **本地存储**：Tauri 桌面端内置 SQLite（`rusqlite` bundled）落盘至本机应用数据目录；浏览器预览模式下自动降级为 `localStorage`，双端零报错。
- **四专家 Agent**：硬件 / 固件 / Linux-ROS / 测试四专家共享工程档案、器件仓、Bug 与能力画像上下文，回答强制附知识库引用出处与「理解确认点（先理解后代劳）」，支持一键沉淀至 Bug 图谱；未配密钥或断网时自动降级为本地知识库离线陪跑模式。

### M2 工程识别、适配器与硬件日志判定闭环
- **硬件工程自动识别（不写死硬件）**：支持 Keil（`.uvprojx`）、STM32CubeIDE、CMake、PlatformIO、ESP-IDF、Arduino、ROS 2、KiCad 等特征文件扫描与工程档案生成，无法识别时安全降级为「通用工程」。
- **六步项目陪跑工作流**：需求拆解 → 方案设计（理解确认点）→ 代码 Diff 审查 → 编译烧录（高风险烧录**强制二次确认闸门 + 全程审计日志**）→ 串口/上位机日志机器判卷 → 复盘沉淀与项目评审。
- **机器判卷引擎**（[src/lib/judge.ts](file:///D:/Projects/Embedded/src/lib/judge.ts)）：支持 `PASS / FAIL / TIMEOUT` 自动判定、8 类常见嵌入式崩溃签名（HardFault / Guru Meditation / Watchdog / Assert / Brownout / Heap-Stack / I2C BUSY / Linux-ROS2）、ARM Cortex-M `CFSR / HFSR / BFAR / PC / LR` 寄存器位域解码与源码 `文件:行` 定位，FAIL 一键沉淀进 Bug 图谱。

### M3 成长闭环（图谱、画像、计划、知识库、器件推荐）
- **个人 Bug 图谱**（`@xyflow/react`）：Bug 节点 ↔ 知识点节点关系图 + 前置依赖边，五档掌握度着色，自动识别并置顶「高置信盲区」（自评把握度高但反复出错），支持筛选、自评调整与手动补录。
- **能力画像与薄弱点攻坚**：六维横向条形图 + 周趋势折线图 + 针对薄弱点的机器判卷微练习（答对自动回写知识点掌握度与能力画像）。
- **嵌入式专业知识库**：公共种子库（HardFault/UART-DMA/I2C 死锁/看门狗掉电/ROS2 TF）+ 厂商手册官方索引（STM32 RM0008 / ESP32-S3 / RK3568 & D500）+ 个人知识层导入，全本地离线 BM25+标签混合检索。
- **器件仓与三档项目推荐**：支持单条录入与 BOM CSV 批量导入，结合库存 × 画像 × 盲区实时生成练手/进阶/挑战三档项目，一键采纳直接创建陪跑项目并写入每日计划。

### M4 比赛打磨与导出
- 顶部 `DEMO: ON/OFF` 演示模式与设置页「恢复比赛 3 分钟黄金路径初始演示数据」一键复原。
- 支持一键导出：个人成长报告（`.md`）、Bug 图谱（`.json`）、器件仓（`.csv`）。
- 全程断网可运行、可演示。

---

## 二、如何运行与打包 Windows exe

### 1. 直接双击运行 Windows 桌面应用（推荐）
已编译完成免安装单文件可执行程序，直接双击即可运行（内嵌全部前端与本地知识库，断网可用）：
- 便携版输出：`D:\Projects\Embedded\release\EmbeddedMentor.exe`
- 原始构建产物：`D:\Projects\Embedded\src-tauri\target\release\embedded-mentor.exe`

### 2. 开发模式本地预览
```powershell
npm run dev
# 访问 http://localhost:1420
```

### 3. 重新编译打包与清理临时工具链
本次打包采用**隔离式临时 Rust 工具链**（`D:\Projects\Embedded\.rust-tmp` + 本机已有的 `llvm-mingw`），未修改系统 PATH，也未安装 Visual Studio Build Tools：
- **项目完成后一键清理临时 Rust 工具链**：
  ```powershell
  Remove-Item -Recurse -Force "D:\Projects\Embedded\.rust-tmp"
  ```
- **如需重新编译 `.exe`**（清理前）：
  ```powershell
  $env:RUSTUP_HOME = "D:\Projects\Embedded\.rust-tmp\.rustup"
  $env:CARGO_HOME = "D:\Projects\Embedded\.rust-tmp\.cargo"
  $env:PATH = "D:\Projects\Embedded\.rust-tmp\.cargo\bin;D:\Tools\MinGW\llvm-mingw-20260224-ucrt-x86_64\llvm-mingw-20260224-ucrt-x86_64\bin;" + $env:PATH
  npm run tauri -- build --no-bundle
  ```

---

## 三、自测验证记录与已知限制

### 已完成验证
- `npm install`：135 个依赖包安装成功，0 vulnerabilities。
- `npm run build`（`tsc && vite build`）：TypeScript 严格模式零报错，Vite 生产产物构建通过（`dist/`）。
- `npm run tauri -- build --no-bundle`：Tauri 2 + `rusqlite` + Windows 凭据管理器 `keyring` 编译通过，成功产出 `embedded-mentor.exe`。
- 生产静态服务冒烟验证：`vite preview` 返回 `HTTP_STATUS=200`。

### 已知限制
1. **真实硬件工程路径待补充**：按项目书 §14，当前内置了导览小车（STM32RCT6 CMake + RK3568 ROS 2）两份样本工程与 FAIL/PASS 回放日志；收到你的真实本地工程路径后，可直接在「项目工作台 → 导入本地硬件工程」中自动识别并实测。
2. **未代码签名提示**：自编译的 Windows `.exe` 未做商业 EV 签名，首次双击若触发 Windows SmartScreen 提示，点击「更多信息 → 仍要运行」即可。
3. **公共知识库云端同步**：当前采用本地版本校验 + 内置种子库离线可用；后续接入静态版本清单端点即可启用增量拉取。
