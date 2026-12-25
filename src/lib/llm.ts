import type {
  BugRecord,
  CitationRef,
  DeviceItem,
  ExpertRole,
  KnowledgeDoc,
  KnowledgeNode,
  Project,
  ProviderConfig,
} from "@/types/models";
import { hitsToCitations, hybridSearchKnowledge } from "@/lib/rag";
import { nativeGetProviderKey } from "@/lib/tauriBridge";

export const EXPERT_META: Record<
  ExpertRole,
  { name: string; code: string; scope: string; systemRole: string }
> = {
  hardware: {
    name: "硬件专家",
    code: "EXP-HW",
    scope: "电路 / 器件 / 供电 / 信号完整性",
    systemRole:
      "你是嵌入式硬件专家，专精原理图排查、电源退耦、电平转换、I2C/SPI/UART 信号与器件选型。",
  },
  firmware: {
    name: "固件专家",
    code: "EXP-FW",
    scope: "MCU / 外设驱动 / DMA / RTOS",
    systemRole:
      "你是嵌入式固件专家，专精 STM32/ESP32/ARM Cortex-M 外设驱动、DMA 环形缓冲、中断优先级、链接脚本与 HardFault 寄存器定位。",
  },
  "linux-ros": {
    name: "Linux-ROS 专家",
    code: "EXP-ROS",
    scope: "Linux 驱动 / ROS 2 / 导航 / 上位机",
    systemRole:
      "你是嵌入式 Linux 与 ROS 2 专家，专精上位机串口通信、udev 规则、TF2 坐标树、雷达驱动与边缘部署。",
  },
  testing: {
    name: "测试验证专家",
    code: "EXP-QA",
    scope: "测试用例 / 机器判卷 / 故障复现",
    systemRole:
      "你是嵌入式测试与验证专家，专精设计可机器判卷的串口/日志验收用例、边界压测、故障注入与回归验证。",
  },
};

export interface ExpertContext {
  project?: Project;
  activeFileName?: string;
  activeFileSnippet?: string;
  recentBuildOutput?: string;
  devices: DeviceItem[];
  recentBugs: BugRecord[];
  weakNodes: KnowledgeNode[];
  knowledgeDocs: KnowledgeDoc[];
}

export async function testProviderConnection(
  provider: ProviderConfig,
  overrideKey?: string
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = performance.now();
  const apiKey = overrideKey ?? (await nativeGetProviderKey(provider.id));

  if (provider.preset !== "ollama" && !apiKey) {
    return { ok: false, latencyMs: 0, message: "未配置 API Key" };
  }

  try {
    const cleanBase = provider.baseUrl.replace(/\/+$/, "");
    let res: Response;

    if (provider.apiFormat === "anthropic") {
      res = await fetch(`${cleanBase}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey || "",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: provider.model,
          max_tokens: 16,
          messages: [{ role: "user", content: "ping" }],
        }),
      });
    } else {
      res = await fetch(`${cleanBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: provider.model,
          max_tokens: 16,
          messages: [{ role: "user", content: "ping" }],
        }),
      });
    }

    const latencyMs = Math.round(performance.now() - start);
    if (res.ok) {
      return { ok: true, latencyMs, message: `连接成功 (${latencyMs}ms)` };
    }

    const errText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) {
      return { ok: false, latencyMs, message: `鉴权失败 (${res.status})：API Key 无效或无权限` };
    }
    if (res.status === 402 || /insufficient|balance|quota/i.test(errText)) {
      return { ok: false, latencyMs, message: `余额不足或额度耗尽 (${res.status})` };
    }
    if (res.status === 404) {
      return { ok: false, latencyMs, message: `接口地址或模型名不存在 (404)` };
    }
    return {
      ok: false,
      latencyMs,
      message: `请求失败 (${res.status}): ${errText.slice(0, 120)}`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      latencyMs,
      message: `网络或跨域错误：${msg}`,
    };
  }
}

export async function askExpertAgent(params: {
  expertRole: ExpertRole;
  userPrompt: string;
  provider: ProviderConfig;
  context: ExpertContext;
}): Promise<{
  content: string;
  citations: CitationRef[];
  understandingPoint: string;
  tokensUsed: number;
  usedOfflineFallback: boolean;
  hasKnowledgeGround: boolean;
}> {
  const { expertRole, userPrompt, provider, context } = params;
  const hits = hybridSearchKnowledge(userPrompt, context.knowledgeDocs, 3);
  // 强证据阈值：防止无关弱词命中冒充手册依据（对标 Embedder 降幻觉机制）
  const strongHits = hits.filter((h) => h.score >= 1.5);
  const citations = hitsToCitations(strongHits);
  const hasKnowledgeGround = citations.length > 0;

  const apiKey = await nativeGetProviderKey(provider.id);
  const canCallRemote = provider.preset === "ollama" || Boolean(apiKey);

  const meta = EXPERT_META[expertRole];
  const boardContextBlock = context.project
    ? [
        `【自动注入板卡与工程上下文（无需学生重复交代）】`,
        `- 工程名称：${context.project.name}（${context.project.projectType}）`,
        `- 目标芯片：${context.project.profile.chip}`,
        `- 串口与波特率：${context.project.profile.serialPort} @ ${context.project.profile.baudRate}`,
        context.project.profile.peripherals.length > 0
          ? `- 已识别外设/引脚资源：${context.project.profile.peripherals.join(", ")}`
          : "",
        context.activeFileName ? `- 编辑器当前打开文件：${context.activeFileName}` : "",
        context.activeFileSnippet
          ? `- 当前文件片段：\n${context.activeFileSnippet.slice(0, 600)}`
          : "",
        context.recentBuildOutput
          ? `- 最近构建输出摘要：\n${context.recentBuildOutput.slice(-400)}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  const systemPrompt = [
    meta.systemRole,
    "你正在担任「嵌入式项目陪跑导师」，必须严格遵守以下反幻觉与工程验证铁律：",
    "1. 寄存器/时序/电气参数零编造：若下方「本地知识库检索结果」为空，你必须在【依据出处】中明确写出「知识库无此依据，以下为推测」，严禁编造具体寄存器地址、位偏移或电气极限值。",
    "2. 回答末尾必须固定包含以下三段（标题原样保留）：",
    "   【结论】一句话直接给根因判断或可执行方案；",
    "   【依据出处】列出命中的本地知识库文档名与章节；若未命中，必须写「知识库无此依据，以下为推测」；",
    "   【验证方法】明确写出如何用示波器 / 逻辑分析仪 / 串口日志 / 寄存器读回进行实测验证。",
    "3. 在最末补充一句 `【理解确认点】...` 供学生确认。",
    boardContextBlock,
    context.recentBugs.length > 0
      ? `\n最近 Bug 记录：${context.recentBugs
          .slice(0, 3)
          .map((b) => `${b.title} (${b.status})`)
          .join("；")}`
      : "",
    hasKnowledgeGround
      ? `\n【本地知识库检索结果】\n${citations
          .map((c, i) => `[${i + 1}] ${c.docTitle} (${c.chapter}): ${c.snippet}`)
          .join("\n")}`
      : "\n【本地知识库检索结果】无直接命中条目（必须明确声明「知识库无此依据，以下为推测」）。",
  ]
    .filter(Boolean)
    .join("\n");

  if (canCallRemote) {
    try {
      const cleanBase = provider.baseUrl.replace(/\/+$/, "");
      let content = "";
      let tokensUsed = 0;

      if (provider.apiFormat === "anthropic") {
        const res = await fetch(`${cleanBase}/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey || "",
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: provider.model,
            max_tokens: 1024,
            system: systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        content = data.content?.[0]?.text ?? "";
        tokensUsed =
          (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0);
      } else {
        const res = await fetch(`${cleanBase}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: provider.model,
            temperature: 0.25,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        content = data.choices?.[0]?.message?.content ?? "";
        tokensUsed =
          data.usage?.total_tokens ?? Math.round((systemPrompt.length + content.length) / 3);
      }

      if (content) {
        const upMatch = content.match(/【理解确认点】(.+)/);
        return {
          content,
          citations,
          understandingPoint:
            upMatch?.[1]?.trim() ||
            "我已理解上述结论与依据，并清楚如何通过实测信号验证。",
          tokensUsed,
          usedOfflineFallback: false,
          hasKnowledgeGround,
        };
      }
    } catch {
      // Fall through to grounded offline response
    }
  }

  // 本地知识库离线模式：严格遵守三段输出 + 无依据绝不编造
  const boardBrief = context.project
    ? `${context.project.name}（${context.project.profile.chip}，${context.project.profile.serialPort}@${context.project.profile.baudRate}）`
    : "通用硬件工程";

  let fallbackContent = "";
  if (hasKnowledgeGround) {
    const primaryHit = strongHits[0].doc;
    const citationLines = citations
      .map((c, idx) => `${idx + 1}. **${c.docTitle}**（\`${c.chapter}\`）`)
      .join("\n");

    fallbackContent = [
      `已结合当前板卡上下文（${boardBrief}）检索本地知识库，命中 ${citations.length} 条权威依据：`,
      "",
      primaryHit.content,
      "",
      `**【结论】** 针对你关于「${userPrompt.slice(0, 36)}」的问题，请优先按「${primaryHit.title}」中的关键位域与防护步骤排查并修改源码。`,
      `**【依据出处】**\n${citationLines}`,
      `**【验证方法】** 在工作台修改代码并重新编译烧录后，通过底部串口监视器抓取真实输出（或用示波器/逻辑分析仪实测总线波形、通过调试器读回对应故障寄存器），将日志送入「机器判卷」确认返回 PASS。`,
    ].join("\n");
  } else {
    fallbackContent = [
      `已结合当前板卡上下文（${boardBrief}）检索全部本地知识库（${context.knowledgeDocs.length} 篇），**未检索到该具体寄存器/时序/电气参数的原文依据**。`,
      "",
      `**【结论】** 知识库无此依据，以下为推测：在未核对原厂数据手册/参考手册前，禁止直接硬编码未知寄存器地址或电气极限值；建议先将对应芯片 PDF 手册章节导入「嵌入式知识库 → 个人知识层」，或配置云端大模型辅助查阅。`,
      `**【依据出处】** 知识库无此依据，以下为推测（本地公共种子库与个人知识层均无匹配条目）。`,
      `**【验证方法】** 打开原厂参考手册核对寄存器复位值与位定义后，使用调试探针（ST-Link / J-Link）或串口打印读回寄存器实测值，并配合示波器测量引脚电平与时序。`,
    ].join("\n");
  }

  return {
    content: fallbackContent,
    citations,
    understandingPoint: hasKnowledgeGround
      ? `我已核对引用出处「${citations[0].chapter}」，并将通过真实日志或寄存器读回验证修复。`
      : "我明白当前知识库无此参数依据，必须先核对原厂手册并实测读回，不盲猜寄存器值。",
    tokensUsed: 0,
    usedOfflineFallback: true,
    hasKnowledgeGround,
  };
}
