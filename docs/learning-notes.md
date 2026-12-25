# M-1 学习笔记：附录 A 全部 14 个开源项目研读与方案校准

> 产出阶段：M-1（先学习，后实施）
> 日期：2026-12-25
> 目标：逐个研读《嵌入式项目陪跑导师-项目书.md》附录 A 的 14 个参考项目，沉淀核心机制、借鉴边界、不借项与开源协议限制，并据此校准本产品的技术实现方案。

---

## 一、学习陪跑类（学成长闭环）

### 1. DeepTutor (`HKUDS/DeepTutor`)
- **地址**：https://github.com/HKUDS/DeepTutor ｜ https://deeptutor.info ｜ arXiv:2604.26962
- **协议**：Apache License 2.0（可参考架构与思路，保留许可声明）
- **解决的问题**：构建 Agent 原生的终身个性化学习工作区，将多模式学习与长期可审计记忆统一在同一会话运行时内。
- **核心结构与机制**：
  - **两层插件模型**：单步原子工具（Tools）+ 多阶段能力工作流（Capabilities，如 Solve / Mastery Path / Quiz），通过统一 Turn 路由共享上下文；
  - **三层可审计记忆（L1→L2→L3）**：L1 原始交互轨迹、L2 提炼的离散事实/错题模式、L3 综合能力画像，并通过 Memory Graph 建立从结论回溯到原始证据的证据链；
  - **双索引检索**：向量索引 + 结构化上下文图谱结合，回答强制附原文出处。
- **本产品借什么**：
  - 三层记忆映射到本产品：**L1 串口/编译原始日志与对话轨迹 → L2 结构化 Bug 记录（`bug_record`）→ L3 能力画像快照（`capability_snapshot`）与每日计划（`daily_plan`）**，所有画像结论可追溯到具体 Bug 与日志证据；
  - 回答强制附知识库/日志出处机制。
- **明确不借什么**：不引入其重型 Python 多引擎 RAG 集群（LlamaIndex/LightRAG/GraphRAG 全套）和庞大的通用学习模式（沉浸阅读、题库市场等）。

### 2. OpenTutor (`zijinz456/OpenTutor`)
- **地址**：https://github.com/zijinz456/OpenTutor
- **协议**：MIT（可参考结构与算法，保留许可声明）
- **解决的问题**：本地优先、单用户的自适应学习工作区，通过多专家 Agent 与学习科学算法（FSRS/BKT）管理学习节奏。
- **核心结构与机制**：
  - **三专家编排（`services/agent/`）**：Tutor（教学/苏格拉底提问）、Planner（计划排程）、Layout（界面布局）由统一路由编排；
  - **模块化服务分层**：`llm/`（多供应商统一路由）、`search/`（BM25 + 向量混合检索）、`spaced_repetition/`（FSRS 4.5 间隔重复）、`learning_science/`（BKT 掌握度与认知负荷）；
  - **本地优先存储**：SQLite 单库承载全部用户数据。
- **本产品借什么**：
  - 多专家共享上下文 + 清晰的服务层划分（映射到本产品的硬件 / 固件 / Linux-ROS / 测试四专家）；
  - **BM25 + 轻量语义混合检索**思路（本地 SQLite FTS5 + 词向量/余弦重排，零外部服务依赖、断网可用）；
  - 掌握度衰减/复现权重计算思路，用于驱动「每日计划」与薄弱点攻坚。
- **明确不借什么**：不采用其 Next.js + FastAPI 双进程 Docker 部署架构，也不做通用的 12 种自由拖拽学习区块和 PDF 自动生成闪卡题库。

### 3. Lumen Study (`Harukili0321/lumen-study`)
- **地址**：https://github.com/Harukili0321/lumen-study（衍生自 `amosblomqvist/learnharness`）
- **协议**：**AGPL-3.0（强传染性！严禁抄写或复用任何代码，仅借鉴产品概念）**
- **解决的问题**：以摸底→动态规划→渐进教学→变式练习的闭环，把学习过程沉淀为可追踪掌握度的知识图谱与错题本。
- **核心结构与机制**：
  - **五档掌握度着色**：需关注 / 不稳 / 未练习 / 学习中 / 已掌握；
  - **「高置信盲区」机制**：记录用户的自评把握度与真实作答/实战结果，将“自以为懂却反复出错”的知识点自动置顶优先修补；
  - **先预测、再讲解、再检验**的渐进教学节奏。
- **本产品借什么（仅概念）**：
  - Bug 图谱的**五档掌握度着色**与**「高置信盲区」置顶算法**（`self_confidence >= 4 && recurrence_count >= 2` 或低掌握度高自评）；
  - 项目陪跑工作流中“先确认理解点、再落地执行”的互动节奏。
- **明确不借什么**：**零代码复用**；不做 Electron 壳，不做备考模式、考试倒计时、闪卡插件与画板插件。

---

## 二、嵌入式工具类（学硬件闭环）

### 4. Embedist (`mandarwagh9/embedist`)
- **地址**：https://github.com/mandarwagh9/embedist
- **协议**：MIT（可参考桌面结构与命令层划分，保留许可声明）
- **解决的问题**：将 AI 编程助手与真实嵌入式开发（编译、烧录、串口监控）整合进轻量级 Windows 桌面应用。
- **核心结构与机制**：
  - **Tauri 2 + React + TypeScript + Zustand** 架构，产物仅约 5~10MB；
  - **前端分层**：`src/components/` 按领域分组，`src/stores/` 做状态管理，`src/lib/` 放提示词与工具封装；
  - **Rust 命令层（`src-tauri/src/commands/`）**：通过 Tauri `invoke` 暴露 `filesystem.rs`、`serial.rs`、`build/platformio.rs`、`ai.rs` 等原生系统能力，避免前端直接越权操作硬件/文件。
- **本产品借什么**：
  - Tauri 2 前后端命令桥接分层（Rust 侧负责本地文件扫描、工程识别、命令执行、串口监听、SQLite 持久化、Windows 凭据管理器读写；React 侧专注 UI 与交互编排）；
  - Zustand 模块化 Store 组织方式。
- **明确不借什么**：**不做自研代码编辑器（不集成 Monaco Editor）**（项目书 §3 明确不做）；不将工程能力写死为仅支持 PlatformIO/ESP32。

### 5. platformio.mcp (`powerdragonfire/platformio.mcp`)
- **地址**：https://github.com/powerdragonfire/platformio.mcp
- **协议**：MIT（可参考判定状态机与崩溃签名设计，保留许可声明）
- **解决的问题**：为 AI Agent 提供结构化的真实硬件操作与自动化验证闭环，避免让大模型直接吞咽几十 KB 原始串口日志。
- **核心结构与机制**：
  - **核心判定机制 `pio_flash_and_verify`**：烧录后监听串口输出，命中期望正则（`expect`）判 **PASS**，命中崩溃签名（`fail_on`）判 **FAIL** 并自动解码定位到源码 `文件:行`，超时判 **TIMEOUT**；
  - **默认崩溃签名库**：`Guru Meditation`、`HardFault`、`abort()`、`assert failed`、`watchdog`、`brownout`、`heap corruption`；
  - **编译错误结构化解析**：从编译器 stderr 提取 `file:line:col` 与错误摘要。
- **本产品借什么**：
  - **机器判卷状态机（`PASS / FAIL / TIMEOUT` + 结构化证据包）**直接作为本产品 §7 工程适配器的 `judge(log, expectation)` 核心实现；
  - 默认崩溃签名库 + 扩展 STM32/Linux-ROS 崩溃签名（如 `Segfault`、`Kernel panic`、`OOM`、`ROS node died`、`I2C NACK`、`DMA transfer error`）；
  - 日志摘要截断策略，送入大模型前只传关键上下文以控 token。
- **明确不借什么**：不强制依赖 Python `uv` 或把产品绑定在 PlatformIO 生态，也不照搬全部 44 个细粒度 MCP 工具。

### 6. embedded-debugger-mcp (`Adancurusul/embedded-debugger-mcp`)
- **地址**：https://github.com/Adancurusul/embedded-debugger-mcp
- **协议**：MIT（可参考故障诊断证据包结构与安全策略，保留许可声明）
- **解决的问题**：让 AI Agent 通过调试探针（ST-Link/J-Link/DAPLink）对目标 MCU 进行底层寄存器级崩溃诊断与源码行回溯。
- **核心结构与机制**：
  - **双后端抽象**：`probe-rs`（原生）与 `OpenOCD`（GDB RSP）；
  - **`diagnose_fault`**：一次性采集 Cortex-M 故障寄存器（`CFSR / HFSR / MMFAR / BFAR / SHCSR / CPUID`）与 `PC / SP / LR`，打包成紧凑的结构化证据包（只给事实位域，不武断下结论）；
  - **`unwind_exception`**：结合带调试符号的 ELF 文件映射崩溃地址到源码文件与行号；
  - **默认安全策略**：Flash 擦除等破坏性操作默认禁用，必须显式授权。
- **本产品借什么**：
  - **结构化故障证据包设计**：当串口/日志中出现 Cortex-M 故障寄存器转储或 HardFault 现场时，自动解码 `CFSR/HFSR/BFAR/PC/LR` 字段并附带手册依据，作为专家 Agent 的诊断输入；
  - 探针状态探测与危险操作默认禁用的安全习惯。
- **明确不借什么**：首期不把重型 `probe-rs` 原生全套调试器直接编译进桌面端主进程（改为通过可插拔适配器调用本机 CLI 探针工具或解析崩溃转储，降低编译与硬件驱动兼容风险）。

### 7. 司南 sinan-agent (`ChristosTJC/sinan-agent`)
- **地址**：https://github.com/ChristosTJC/sinan-agent
- **协议**：**MIT + NO CLAUDE（自创协议！严禁复用任何代码或知识库原文，仅借鉴设计思路）**
- **解决的问题**：面向嵌入式开发者的 CLI 智能体工作台，提供工程自动检测、安全分级与调试轨迹审计。
- **核心结构与机制**：
  - **六阶段 Agent Loop**：理解 → 检索 → 规划 → 执行 → 验证 → 沉淀；
  - **工具安全分级**：`SAFE / LOW`（只读，直接执行）、`MEDIUM`（编译/写文件，提示确认）、`HIGH`（烧录/串口写入/上电/电机动作，强制用户闸门确认），每次动作落盘审计日志；
  - **多构建系统自动检测**：扫描特征文件识别 PlatformIO / CMake / Make / Arduino 等；
  - **内置分层知识库目录结构**：按 MCU / 协议 / 传感器 / 错误码分类组织。
- **本产品借什么（仅思路）**：
  - **三档安全闸门 + 不可篡改审计日志表（`audit_log`）**；
  - 工程特征文件自动扫描识别流程（扩展支持 Keil `.uvprojx`、STM32CubeIDE `.project/.cproject`、CMake、PlatformIO、ESP-IDF、Arduino、ROS `package.xml`、KiCad 等）；
  - 六步项目陪跑工作流的状态流转思路。
- **明确不借什么**：**零代码、零文案复用**；不走纯 CLI 形态；以真机/回放闭环 + 成长图谱拉开代差。

---

## 三、UI 设计类（学审美与质感）

### 8. UI UX Pro Max Skill (`nextlevelbuilder/ui-ux-pro-max-skill`)
- **地址**：https://github.com/nextlevelbuilder/ui-ux-pro-max-skill（本机已安装 Skill）
- **协议**：MIT
- **核心机制**：三层设计令牌架构（`Primitive 原始值 → Semantic 语义变量 → Component 组件变量`），通过 CSS 变量实现深/浅双主题零硬编码切换；强调空态/加载态/错误态、焦点态与对比度规范。
- **本产品借什么**：将工程图纸风（浅色纸面底 `#F7F6F2` + 细网格 / 深色石墨底 `#141517` + 工程橙 `#E05A1E` 强调色）完整抽象为三层 CSS 变量令牌，落盘至 `src/styles/tokens.css` 与 `docs/design-system.md`。
- **明确不借什么**：不引入花哨的多彩渐变或消费级营销模板。

### 9. Anthropic frontend-design Skill (`anthropics/skills`)
- **地址**：https://github.com/anthropics/skills（本机已安装 Skill）
- **协议**：Apache 2.0
- **核心机制**：反对通用“AI 味”（紫粉渐变、大圆角卡片堆砌、千篇一律系统字体），强调基于产品语境建立鲜明、克制、有主见的工业/编辑/精密仪器视觉体系。
- **本产品借什么**：确立**「精密工程图纸 + 示波器/逻辑分析仪面板」**的独特视觉辨识度——1px 锐利细边框、2px~4px 小圆角、等宽字体（`JetBrains Mono` / `Cascadia Mono`）标注数值与地址、克制的单强调色、高信息密度但呼吸有序。
- **明确不借什么**：不做无意义的玻璃拟态、发光霓虹与过度动画。

### 10. shadcn/ui (`shadcn-ui/ui`)
- **地址**：https://github.com/shadcn-ui/ui
- **协议**：MIT
- **核心机制**：基于 Radix UI / Tailwind CSS / CSS 变量的源码级组件原语，含可折叠侧边栏（Sidebar）、基于 `cmdk` 的命令面板（Command Palette, `Ctrl+K`）、Dialog/Tabs/Badge/Switch/Select 等。
- **本产品借什么**：采用其组件结构与 CSS 变量主题体系，定制工程图纸风的基础组件库（Button、Card、Badge、Dialog、Tabs、Switch、CommandPalette、Sidebar）。
- **明确不借什么**：不直接照搬默认圆角与 SaaS 阴影风格，全部收紧为 1px 细边框 + 2px/4px 锐利圆角。

### 11. Magic UI (`magicuidesign/magicui`)
- **地址**：https://github.com/magicuidesign/magicui
- **协议**：MIT
- **核心机制**：基于 CSS / Motion 的微动效组件（如 `NumberTicker`、`TextAnimate`）。
- **本产品借什么**：**极度克制使用**——仅在开场仪式的图纸名言淡入浮现与关键指标微过渡中使用简洁 CSS 过渡，绝不破坏工程图纸风的冷静克制。
- **明确不借什么**：不用流光边框、霓虹粒子、炫酷背景网格波动等玄幻特效。

### 12. Tremor (`tremorlabs/tremor-npm`)
- **地址**：https://github.com/tremorlabs/tremor-npm
- **协议**：Apache 2.0
- **核心机制**：面向仪表盘的数据可视化组件（KPI Card、`BarList` 横向条形图、AreaChart/LineChart 趋势图），与 Tailwind 深浅主题天然融合。
- **本产品借什么**：参考 Tremor 的 `BarList` 与趋势图范式实现**能力画像横向条形图**（遵循项目书 §4.2“能力画像用横向条形图，不用雷达图炫技”）及能力成长趋势折线图。
- **明确不借什么**：不强绑 Tremor 旧版 Tailwind v3 配置导致与 Tailwind v4 冲突，使用轻量 SVG/Recharts + 工程图纸风组件封装同等能力的 `BarList` 与趋势图，确保双主题零硬编码颜色。

### 13. React Flow (`xyflow/xyflow`, `@xyflow/react`)
- **地址**：https://github.com/xyflow/xyflow
- **协议**：MIT
- **核心机制**：声明式节点图谱画布，支持自定义节点（`nodeTypes` 置于组件外防重渲染）、自定义边（`BaseEdge`）、缩放平移、小地图与筛选聚焦。
- **本产品借什么**：作为**Bug 图谱**核心画布，渲染两类自定义节点（Bug 节点 vs 知识点节点）和两类边（`Bug ↔ 知识点`、`知识点前置关系`），节点按五档掌握度着色，高置信盲区置顶并带醒目工程橙标注。
- **明确不借什么**：不开放复杂节点拖拽连线编辑器，聚焦排查、筛选、点击看详情与手动补录。

---

## 四、配置界面类

### 14. CC Switch (`farion1231/cc-switch`)
- **地址**：https://github.com/farion1231/cc-switch
- **协议**：MIT
- **核心机制**：Tauri v2 桌面应用，采用「供应商卡片列表 + 状态标识（启用中/预设）+ 一键切换生效 + 卡片内联 Token/费用统计 + 测试连接」的交互范式。
- **本产品借什么**：完整复刻其交互形态到「设置 → 模型供应商」：预设 DeepSeek / 通义千问 / 智谱 / Kimi / OpenAI / Anthropic / Ollama + 自定义卡片；每卡含 API Key（掩码显示，底层存凭据管理器）、模型名下拉+手填、Base URL、测试连接（返回延迟或具体错误原因）、启用为主供应商开关、本月 Token 用量与预估花费，并支持四专家独立覆盖模型。
- **明确不借什么**：不做本机代理路由服务器（Routing Mode）和多 CLI 配置文件改写，专注本软件内的多供应商统一调用。

---

## 五、基于 M-1 学习的架构校准结论

1. **三层闭环缝合架构**：
   - **硬件闭环层**（借鉴 Embedist + platformio.mcp + embedded-debugger-mcp + 司南安全分级）：工程识别 → 适配器构建/烧录（确认闸门 + 审计日志）→ 串口/SSH/回放日志采集 → 机器判卷（PASS/FAIL/TIMEOUT + 崩溃签名解码）→ FAIL 自动生成 Bug 草稿；
   - **成长闭环层**（借鉴 DeepTutor 三层记忆 + OpenTutor 服务分层与混合检索 + Lumen Study 五档掌握度/高置信盲区概念）：Bug 草稿确认入图谱 → 更新知识点掌握度与高置信盲区 → 重算能力画像快照 → 生成每日计划与薄弱点机器判卷攻坚练习；
   - **知识库底座**：公共嵌入式知识种子库（协议速查、错误码/崩溃签名、外设范例、调试方法论、器件常识）+ 厂商手册索引 + 个人知识层，本地 BM25+语义混合检索，回答强制附出处。
2. **能力画像图表统一决定**：按 §4.2 工程图纸风原则，驾驶舱与能力画像页统一采用**横向条形图（BarList）+ 历史趋势图**，不使用雷达图。
3. **协议合规清单**：MIT / Apache 2.0 借鉴来源将在交付说明与 `THIRD_PARTY_NOTICES.md` 中完整列明；AGPL-3.0（Lumen Study）与 MIT+NO CLAUDE（司南）严格零代码复用。
