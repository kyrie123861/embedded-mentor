# 第三方开源组件与借鉴边界声明（Third-Party Notices）

本项目（嵌入式项目陪跑导师）为面向嵌入式/物联网学生的原创项目陪跑工作台。核心原创内容包括：**硬件报错到个人 Bug 图谱的沉淀数据模型、机器判卷到六维能力画像与每日计划的联动闭环、器件仓三档项目推荐引擎、以及工程图纸风双主题交互体系**。

以下开源项目为本产品开发过程中的技术参考、依赖库或设计借鉴来源，均严格遵守其开源许可协议：

## 1. 直接依赖的开源库
- **Tauri 2** & **tauri-build** (Apache-2.0 / MIT) — https://github.com/tauri-apps/tauri
- **React 19** & **react-dom** (MIT) — https://github.com/facebook/react
- **Zustand** (MIT) — https://github.com/pmndrs/zustand
- **@xyflow/react (React Flow)** (MIT) — https://github.com/xyflow/xyflow
- **cmdk** (MIT) — https://github.com/pacocoursey/cmdk
- **lucide-react** (ISC) — https://github.com/lucide-icons/lucide
- **clsx** (MIT) & **tailwind-merge** (MIT) — 样式类名合并工具
- **Tailwind CSS** & **@tailwindcss/vite** (MIT) — https://github.com/tailwindlabs/tailwindcss
- **Vite** & **@vitejs/plugin-react** (MIT) — https://github.com/vitejs/vite
- **TypeScript** (Apache-2.0) — https://github.com/microsoft/TypeScript
- **monaco-editor** & **@monaco-editor/react** (MIT) — https://github.com/microsoft/monaco-editor
- **ts-fsrs** (MIT) — https://github.com/open-spaced-repetition/ts-fsrs（嵌入式知识点 FSRS 间隔重复调度引擎）
- **pdfjs-dist** (Apache-2.0) — https://github.com/mozilla/pdf.js（本地 PDF 芯片手册按页文本解析与切分）
- **rusqlite** (MIT)、**keyring** (MIT / Apache-2.0)、**serialport-rs** (MPL-2.0)、**serde** & **serde_json** (MIT / Apache-2.0) — Rust 桌面原生层依赖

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

## 4. 嵌入式知识库开源文档来源与协议处理（项目书附录 B）

### 4.1 可合法打包分发的开源文档节选（Apache-2.0 / MIT / CC-BY-4.0）
以下开源仓库的文档原文通过 `scripts/fetch-open-docs.mjs` 拉取并按章节切分入库（`src/data/openSourceKnowledge.json`），每条知识均保留原仓库、文件路径、章节与许可声明：
- **ESP-IDF Documentation** (`espressif/esp-idf`, Apache-2.0) — https://github.com/espressif/esp-idf
- **Zephyr RTOS Documentation** (`zephyrproject-rtos/zephyr`, Apache-2.0) — https://github.com/zephyrproject-rtos/zephyr
- **FreeRTOS Kernel Documentation** (`FreeRTOS/FreeRTOS-Kernel`, MIT) — https://github.com/FreeRTOS/FreeRTOS-Kernel
- **RT-Thread Documentation** (`RT-Thread/rt-thread`, Apache-2.0) — https://github.com/RT-Thread/rt-thread
- **LVGL Documentation** (`lvgl/lvgl`, MIT) — https://github.com/lvgl/lvgl
- **ROS 2 Documentation** (`ros2/ros2_documentation`, Apache-2.0 / CC-BY-4.0) — https://github.com/ros2/ros2_documentation
- **ARM CMSIS_5 Documentation** (`ARM-software/CMSIS_5`, Apache-2.0) — https://github.com/ARM-software/CMSIS_5

### 4.2 仅索引与链接引用、严禁打包原文的来源（GPL / LGPL / 厂商版权）
- **Linux Kernel Documentation** (`torvalds/linux`, GPL-2.0) — 仅保留主题索引与 `docs.kernel.org` 官方链接，**零原文打包**。
- **Arduino Core & Docs** (`arduino/ArduinoCore-avr`, LGPL-2.1) — 仅保留主题索引与 `docs.arduino.cc` 官方链接，**零原文打包**。
- **芯片厂商手册示例索引（ST RM0008 / RM0090、Espressif ESP32 TRM、Raspberry Pi RP2040、GigaDevice GD32、常见嵌入式 Linux 单板机通用入口）** — 仅内置官方下载入口与章节导航；用户自行下载 PDF 后在本机切分索引，仅存本地，不随安装包分发。

## 5. 考证刷题模块题库结构参考与版权声明（v2.4）

本项目内置的 **343 道**软考「嵌入式系统设计师」刷题题库（`src/data/examBank/`）全部按公开考试大纲知识点**原创编写**（含题干、四选项、答案、解析、知识点标签与 L1–L4 难度分层），**严禁且未整套搬运任何历年真题原文或教材原文**。

以下开源项目仅为本模块的数据结构、章节组织或导入格式参考来源，**严格只学结构、零题目内容搬运**：
- **AndruGuo/RuanKaoTiKu** (https://github.com/AndruGuo/RuanKaoTiKu) — 参考知识点标签体系、L1–L4 难度分层与结构化解析字段设计，**零题库原文复用**。
- **novadusk/EmbedHub** (https://github.com/novadusk/EmbedHub) — 参考轻量化 Markdown 题库导入语法格式（`src/lib/examImporter.ts` 与 `docs/templates/sample-questions.md`），**零题库原文复用**。
- **ruankaodaren/ruankao** (https://github.com/ruankaodaren/ruankao) — 参考软考科目与章节的层级组织方式（`src/data/examBank/chapters.ts`），**零题库原文复用**。

用户自行导入的 JSON / Markdown 题库仅保存在用户本机 SQLite / 本地存储中，不随软件对外分发，版权责任归导入者自负。
