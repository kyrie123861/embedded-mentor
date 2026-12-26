/**
 * 本地 PDF 芯片手册按页解析与切分引擎（100% 本地运行，不上传）
 * 使用 pdfjs-dist legacy 构建确保兼容全部 Windows WebView2 版本：
 * - 支持页码范围（startPage / endPage）与分批导入
 * - 明确返回总页数、实际导入范围、跳过空白页数与截断状态，绝不静默丢页
 */
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { KnowledgeDoc } from "@/types/models";

// 绑定本地打包的 PDF.js Worker，确保桌面端完全离线可用
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfImportOptions {
  startPage?: number;
  endPage?: number;
  maxPages?: number;
}

export interface PdfImportResult {
  fileName: string;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  importedPages: number;
  skippedEmptyPages: number;
  truncated: boolean;
  docs: Array<Omit<KnowledgeDoc, "id" | "version">>;
}

function inferTagsFromText(
  fileName: string,
  text: string
): {
  chipFamily: string;
  peripheral: string;
  protocol: string;
  tags: string[];
} {
  const combined = `${fileName} ${text}`.toUpperCase();
  const chipFamily = combined.includes("STM32")
    ? "STM32/Cortex-M"
    : combined.includes("ESP32")
    ? "ESP32"
    : combined.includes("RP2040") || combined.includes("RP2350")
    ? "RP2040/Cortex-M"
    : combined.includes("GD32")
    ? "GD32/Cortex-M"
    : combined.includes("LINUX") || combined.includes("IMX6") || combined.includes("RK35")
    ? "嵌入式Linux"
    : "通用MCU/手册";

  const peripheral = combined.includes("DMA")
    ? "DMA"
    : combined.includes("UART") || combined.includes("USART")
    ? "UART"
    : combined.includes("I2C")
    ? "I2C"
    : combined.includes("SPI")
    ? "SPI"
    : combined.includes("TIM") || combined.includes("PWM")
    ? "TIM/PWM"
    : combined.includes("ADC")
    ? "ADC"
    : "手册原文";

  const protocol = combined.includes("I2C")
    ? "I2C"
    : combined.includes("SPI")
    ? "SPI"
    : combined.includes("UART") || combined.includes("USART")
    ? "UART"
    : combined.includes("CAN")
    ? "CAN"
    : "手册参考";

  const tags = new Set<string>(["PDF手册", chipFamily, peripheral]);
  for (const kw of [
    "DMA",
    "中断",
    "UART",
    "USART",
    "I2C",
    "SPI",
    "TIM",
    "PWM",
    "ADC",
    "GPIO",
    "NVIC",
    "CFSR",
    "时钟",
    "波特率",
    "寄存器",
  ]) {
    if (combined.includes(kw.toUpperCase())) tags.add(kw);
  }
  return { chipFamily, peripheral, protocol, tags: Array.from(tags) };
}

/**
 * 解析 PDF 二进制字节流并按页切分为可检索的知识条目（支持页码范围与分批导入）
 */
export async function parseLocalPdfBytesToKnowledgeDocs(
  fileName: string,
  bytes: Uint8Array,
  optionsOrMaxPages: number | PdfImportOptions = 80
): Promise<PdfImportResult> {
  const opts: PdfImportOptions =
    typeof optionsOrMaxPages === "number"
      ? { maxPages: optionsOrMaxPages }
      : optionsOrMaxPages;

  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    useWorkerFetch: false,
  });
  const pdf = await loadingTask.promise;

  const totalPages = pdf.numPages;
  const maxBatch = Math.max(1, Math.min(200, Math.floor(opts.maxPages ?? 80)));
  const rangeStart = Math.max(1, Math.min(totalPages, Math.floor(opts.startPage ?? 1)));
  const requestedEnd =
    opts.endPage && Number.isFinite(opts.endPage)
      ? Math.max(rangeStart, Math.min(totalPages, Math.floor(opts.endPage)))
      : Math.min(totalPages, rangeStart + maxBatch - 1);
  const rangeEnd = Math.min(requestedEnd, rangeStart + maxBatch - 1);
  const truncated = rangeEnd < totalPages || rangeStart > 1;

  const baseName = fileName.replace(/\.pdf$/i, "");
  const docs: Array<Omit<KnowledgeDoc, "id" | "version">> = [];
  let skippedEmptyPages = 0;

  for (let p = rangeStart; p <= rangeEnd; p++) {
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();
    const rawText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (rawText.length < 20) {
      skippedEmptyPages++;
      continue;
    }

    const firstSentence = rawText.slice(0, 48).trim();
    const meta = inferTagsFromText(baseName, rawText);

    docs.push({
      title: `${baseName}（第 ${p} 页）`,
      layer: "personal",
      category: "个人笔记",
      chapter: `${fileName} · 第 ${p} 页`,
      content: `> 本地导入 PDF 手册原文节选（文件：\`${fileName}\` · 页码：第 ${p} / ${totalPages} 页）\n\n${rawText.slice(0, 1800)}`,
      sourceRepo: `本地 PDF · ${fileName}`,
      license: "用户本地导入 PDF（仅存本机）",
      chipFamily: meta.chipFamily,
      peripheral: meta.peripheral,
      protocol: meta.protocol,
      pageNumber: p,
      tags: [...meta.tags, `P${p}`, firstSentence.slice(0, 16)].filter(Boolean),
    });
  }

  return {
    fileName,
    totalPages,
    rangeStart,
    rangeEnd,
    importedPages: docs.length,
    skippedEmptyPages,
    truncated,
    docs,
  };
}

/**
 * 解析本地 PDF File 并按页切分为可检索的知识条目
 */
export async function parseLocalPdfToKnowledgeDocs(
  file: File,
  optionsOrMaxPages: number | PdfImportOptions = 80
): Promise<PdfImportResult> {
  const arrayBuffer = await file.arrayBuffer();
  return parseLocalPdfBytesToKnowledgeDocs(
    file.name,
    new Uint8Array(arrayBuffer),
    optionsOrMaxPages
  );
}
