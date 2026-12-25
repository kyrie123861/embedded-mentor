# 第三方开源组件与借鉴边界声明（Third-Party Notices）

本项目（嵌入式项目陪跑导师）为面向嵌入式/物联网学生的原创项目陪跑工作台。核心原创内容包括：**硬件报错到个人 Bug 图谱的沉淀数据模型、机器判卷到六维能力画像与每日计划的联动闭环、器件仓三档项目推荐引擎、以及工程图纸风双主题交互体系**。

以下开源项目为本产品开发过程中的技术参考、依赖库或设计借鉴来源，均严格遵守其开源许可协议：

## 1. 直接依赖的开源库
- **Tauri 2** (Apache-2.0 / MIT) — https://github.com/tauri-apps/tauri
- **React 19** (MIT) — https://github.com/facebook/react
- **Zustand** (MIT) — https://github.com/pmndrs/zustand
- **@xyflow/react (React Flow)** (MIT) — https://github.com/xyflow/xyflow
- **cmdk** (MIT) — https://github.com/pacocoursey/cmdk
- **lucide-react** (ISC) — https://github.com/lucide-icons/lucide
- **Tailwind CSS** (MIT) — https://github.com/tailwindlabs/tailwindcss
- **monaco-editor** & **@monaco-editor/react** (MIT) — https://github.com/microsoft/monaco-editor
- **ts-fsrs** (MIT) — https://github.com/open-spaced-repetition/ts-fsrs（嵌入式知识点 FSRS 间隔重复调度引擎）
- **rusqlite** (MIT) & **keyring** (MIT / Apache-2.0) & **serialport-rs** (MPL-2.0) — https://github.com/serialport/serialport-rs

## 2. 架构与机制参考（MIT / Apache-2.0）
- **DeepTutor** (Apache-2.0, https://github.com/HKUDS/DeepTutor) — 参考 L1→L2→L3 三层可审计记忆映射与引用出处规范。
- **OpenTutor** (MIT, https://github.com/zijinz456/OpenTutor) — 参考多专家分工、本地优先 SQLite 与 BM25+语义混合检索架构。
- **Embedist** (MIT, https://github.com/mandarwagh9/embedist) — 参考 Tauri 2 + React + Zustand 桌面结构与命令层划分。
- **platformio.mcp** (MIT, https://github.com/powerdragonfire/platformio.mcp) — 参考 `PASS / FAIL / TIMEOUT` 机器判卷状态机与崩溃签名库设计。
- **embedded-debugger-mcp** (MIT, https://github.com/Adancurusul/embedded-debugger-mcp) — 参考 Cortex-M 故障寄存器（CFSR/HFSR/BFAR/PC/LR）结构化证据包。
- **CC Switch** (MIT, https://github.com/farion1231/cc-switch) — 参考模型供应商卡片切换、测试连接与用量统计界面形态。
- **UI UX Pro Max Skill** (MIT) & **Anthropic frontend-design Skill** (Apache-2.0) & **shadcn/ui** (MIT) & **Tremor** (Apache-2.0) — 参考三层设计令牌、工程克制美学与横向条形图可视化。

## 3. 仅借鉴概念/思路、严格零代码复用项
- **Lumen Study** (AGPL-3.0) — 仅借鉴「高置信盲区」与五档掌握度着色概念，**零代码复用**。
- **司南 sinan-agent** (MIT+NO CLAUDE) — 仅借鉴安全分级闸门与审计日志思路，**零代码及知识库原文复用**。
