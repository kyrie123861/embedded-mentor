# 设计系统规范：工程图纸风（Engineering Blueprint）

> 生成依据：UI UX Pro Max Skill（三层令牌架构）+ Anthropic frontend-design Skill（反 AI 味克制美学）+ 项目书 §4 UI 规格
> 适用范围：嵌入式项目陪跑导师桌面端全部页面（含开场仪式、陪跑组：今日驾驶/项目陪跑/专家对话、成长组：嵌入刷题/能力攻坚/错题图谱、资料组：知识文库/器件仓库/系统设置）

---

## 1. 视觉方向与反 AI 味基线

- **核心隐喻**：精密工程图纸 × 逻辑分析仪/示波器仪器面板。
- **色彩克制**：黑白灰中性色为主，仅保留**一个工程橙强调色（Engineering Orange）**作为图纸标注与主操作焦点；状态色（成功/警告/错误）仅在判定结果、硬件连接、掌握度档位等语义必需处出现。
- **形体规范**：1px 锐利细边框、2px/4px 小圆角、低/无阴影、等宽字体标注数值/地址/寄存器/日志、高信息密度与清晰分区。
- **严禁清单**：禁止紫粉渐变、霓虹发光、玻璃拟态模糊堆叠、大圆角 SaaS 卡片、无意义 emoji、炫技型雷达图。

---

## 2. 三层设计令牌架构（Primitive → Semantic → Component）

全部颜色通过 CSS 变量定义在 `src/styles/tokens.css`，深/浅双主题切换仅替换 `[data-theme="dark"]` 变量值，**禁止页面硬编码颜色**。

### 2.1 浅色主题（默认：纸面图纸 Paper Draft）
| 语义令牌 | 色值 | 用途 |
|---|---|---|
| `--bg-canvas` | `#F6F5F0` | 主画布纸面底色 |
| `--bg-surface` | `#FFFFFF` | 面板/卡片表面 |
| `--bg-subtle` | `#EEECE4` | 次级区域/表头/代码块底色 |
| `--bg-grid` | `rgba(24, 24, 27, 0.055)` | 图纸细网格线（24px 间距） |
| `--text-primary` | `#16171A` | 主标题与正文 |
| `--text-secondary` | `#52555E` | 次级说明文字 |
| `--text-muted` | `#848894` | 元数据/时间戳/占位符 |
| `--border-default` | `#D7D4C8` | 1px 标准边框 |
| `--border-strong` | `#A9A596` | 强调边框/焦点轮廓 |
| `--accent` | `#D9531E` | 工程橙主强调色（图纸标注色） |
| `--accent-hover` | `#BC4414` | 强调色悬停态 |
| `--accent-soft` | `rgba(217, 83, 30, 0.10)` | 强调色浅底（选中项/高置信盲区） |

### 2.2 深色主题（石墨图纸 Graphite Draft）
| 语义令牌 | 色值 | 用途 |
|---|---|---|
| `--bg-canvas` | `#121316` | 主画布石墨底色 |
| `--bg-surface` | `#191B1F` | 面板/卡片表面 |
| `--bg-subtle` | `#22252B` | 次级区域/表头/日志窗底色 |
| `--bg-grid` | `rgba(255, 255, 255, 0.045)` | 图纸细网格线（24px 间距） |
| `--text-primary` | `#ECECE8` | 主标题与正文 |
| `--text-secondary` | `#A0A4AE` | 次级说明文字 |
| `--text-muted` | `#6D727E` | 元数据/时间戳/占位符 |
| `--border-default` | `#2D3139` | 1px 标准边框 |
| `--border-strong` | `#474D59` | 强调边框/焦点轮廓 |
| `--accent` | `#EA6730` | 工程橙主强调色（深底提亮保证 AA 对比度） |
| `--accent-hover` | `#F47B46` | 强调色悬停态 |
| `--accent-soft` | `rgba(234, 103, 48, 0.15)` | 强调色浅底 |

### 2.3 状态色与五档掌握度着色（双主题语义一致）
- **状态色**：
  - `--status-pass`：浅 `#15803D` / 深 `#34D399`（PASS / 在线 / 已解决）
  - `--status-warn`：浅 `#B45309` / 深 `#FBBF24`（WARNING / 中风险 / 模拟模式）
  - `--status-fail`：浅 `#B91C1C` / 深 `#F87171`（FAIL / 崩溃 / 高风险闸门）
- **Bug 图谱五档掌握度**：
  1. `attention`（需关注）：`--status-fail`
  2. `unstable`（不稳）：`--accent`
  3. `unpracticed`（未练习）：`--text-muted`
  4. `learning`（学习中）：`--status-warn`
  5. `mastered`（已掌握）：`--status-pass`

---

## 3. 排版与间距尺度

- **正文字体**：`'IBM Plex Sans', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif`
- **等宽数据字体**：`'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace`（用于版本号、寄存器、波特率、文件路径、Token 数、分数、日志行号）
- **字号层级**：`11px` 规格标注（大写+字距 `0.08em`）/ `12px` 元数据 / `13px` 紧凑正文 / `14px` 标准正文 / `18px` 页面标题 / `28px~36px` 开场名言。
- **圆角尺度**：`--radius-xs: 2px`（标签、输入框）、`--radius-sm: 4px`（卡片、按钮、弹窗）。
- **布局骨架**：左侧 224px 固定工程导航栏 + 顶部 44px 状态/命令栏（`Ctrl+K` 入口、硬件在线状态、主题切换、演示模式开关）+ 主工作区（16px~20px 统一留白）。

---

## 4. 关键交互态与无障碍规范
- 所有按钮、输入框、标签页具备清晰的 `:hover`、`:focus-visible`（1.5px `--accent` 外框）与 `:disabled` 状态；
- 每个数据视图包含空态提示（指导下一步动作）与错误态反馈；
- 全局快捷键：`Ctrl+K` 打开命令面板，`Esc` 关闭弹窗/跳过开场仪式。
