/**
 * 附录 B 开源文档拉取与章节切分脚本
 * 严格遵守各仓库开源协议：
 * - Apache-2.0 / MIT / CC-BY-4.0：拉取真实 Markdown/RST 原文并按章节切分入库，保留仓库+文件路径+章节出处
 * - GPL-2.0 / LGPL（Linux Kernel / Arduino）：严禁打包正文，仅生成元数据索引与官方链接
 */
import fs from "node:fs";
import path from "node:path";

const SOURCES = [
  {
    idPrefix: "os-espidf-uart",
    repo: "espressif/esp-idf",
    file: "docs/en/api-reference/peripherals/uart.rst",
    url: "https://raw.githubusercontent.com/espressif/esp-idf/master/docs/en/api-reference/peripherals/uart.rst",
    webUrl: "https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/peripherals/uart.html",
    license: "Apache-2.0",
    chipFamily: "ESP32",
    peripheral: "UART",
    protocol: "UART",
    category: "外设范例",
    titlePrefix: "ESP-IDF UART 驱动指南",
    tags: ["ESP32", "ESP-IDF", "UART", "串口", "波特率", "DMA", "FIFO", "中断"],
    maxChunks: 3,
  },
  {
    idPrefix: "os-espidf-i2c",
    repo: "espressif/esp-idf",
    file: "docs/en/api-reference/peripherals/i2c.rst",
    url: "https://raw.githubusercontent.com/espressif/esp-idf/master/docs/en/api-reference/peripherals/i2c.rst",
    webUrl: "https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/peripherals/i2c.html",
    license: "Apache-2.0",
    chipFamily: "ESP32",
    peripheral: "I2C",
    protocol: "I2C",
    category: "协议速查",
    titlePrefix: "ESP-IDF I2C 总线指南",
    tags: ["ESP32", "ESP-IDF", "I2C", "上拉电阻", "ACK", "时钟", "总线"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-espidf-fatal",
    repo: "espressif/esp-idf",
    file: "docs/en/api-guides/fatal-errors.rst",
    url: "https://raw.githubusercontent.com/espressif/esp-idf/master/docs/en/api-guides/fatal-errors.rst",
    webUrl: "https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-guides/fatal-errors.html",
    license: "Apache-2.0",
    chipFamily: "ESP32",
    peripheral: "CPU/Fault",
    protocol: "调试",
    category: "错误码与崩溃",
    titlePrefix: "ESP-IDF 致命错误与 Guru Meditation",
    tags: ["ESP32", "Guru Meditation", "LoadProhibited", "Backtrace", "崩溃", "看门狗", "WDT"],
    maxChunks: 3,
  },
  {
    idPrefix: "os-zephyr-dma",
    repo: "zephyrproject-rtos/zephyr",
    file: "doc/hardware/peripherals/dma.rst",
    url: "https://raw.githubusercontent.com/zephyrproject-rtos/zephyr/main/doc/hardware/peripherals/dma.rst",
    webUrl: "https://docs.zephyrproject.org/latest/hardware/peripherals/dma.html",
    license: "Apache-2.0",
    chipFamily: "通用MCU/STM32",
    peripheral: "DMA",
    protocol: "总线/内存",
    category: "外设范例",
    titlePrefix: "Zephyr RTOS DMA 驱动与中断回调",
    tags: ["Zephyr", "DMA", "DMA 中断", "中断", "传输完成", "回调函数", "STM32", "外设"],
    maxChunks: 3,
  },
  {
    idPrefix: "os-zephyr-spi",
    repo: "zephyrproject-rtos/zephyr",
    file: "doc/hardware/peripherals/spi.rst",
    url: "https://raw.githubusercontent.com/zephyrproject-rtos/zephyr/main/doc/hardware/peripherals/spi.rst",
    webUrl: "https://docs.zephyrproject.org/latest/hardware/peripherals/spi.html",
    license: "Apache-2.0",
    chipFamily: "通用MCU/STM32",
    peripheral: "SPI",
    protocol: "SPI",
    category: "协议速查",
    titlePrefix: "Zephyr RTOS SPI 接口规范",
    tags: ["Zephyr", "SPI", "CPOL", "CPHA", "片选", "时序", "DMA"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-freertos-readme",
    repo: "FreeRTOS/FreeRTOS-Kernel",
    file: "README.md",
    url: "https://raw.githubusercontent.com/FreeRTOS/FreeRTOS-Kernel/main/README.md",
    webUrl: "https://www.freertos.org/Documentation/RTOS_book.html",
    license: "MIT",
    chipFamily: "通用MCU/STM32",
    peripheral: "RTOS/任务",
    protocol: "调度",
    category: "外设范例",
    titlePrefix: "FreeRTOS 内核架构与任务调度",
    tags: ["FreeRTOS", "RTOS", "任务", "队列", "信号量", "中断", "STM32", "ESP32"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-rtthread-uart",
    repo: "RT-Thread/rt-thread",
    file: "documentation/02_quick_start/README.md",
    url: "https://raw.githubusercontent.com/RT-Thread/rt-thread/master/README.md",
    webUrl: "https://www.rt-thread.org/document/site/",
    license: "Apache-2.0",
    chipFamily: "STM32/国产MCU",
    peripheral: "RTOS/设备框架",
    protocol: "UART/DMA",
    category: "外设范例",
    titlePrefix: "RT-Thread 实时操作系统与设备框架",
    tags: ["RT-Thread", "RTOS", "设备驱动", "DMA", "DMA 中断", "UART", "STM32"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-lvgl-intro",
    repo: "lvgl/lvgl",
    file: "README.md",
    url: "https://raw.githubusercontent.com/lvgl/lvgl/master/README.md",
    webUrl: "https://docs.lvgl.io/master/intro/index.html",
    license: "MIT",
    chipFamily: "STM32/ESP32",
    peripheral: "LCD/GUI",
    protocol: "SPI/RGB",
    category: "外设范例",
    titlePrefix: "LVGL 嵌入式图形库",
    tags: ["LVGL", "GUI", "LCD", "DMA", "双缓冲", "SPI", "刷新率"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-ros2-tf2",
    repo: "ros2/ros2_documentation",
    file: "source/Tutorials/Intermediate/Tf2/Introduction-To-Tf2.rst",
    url: "https://raw.githubusercontent.com/ros2/ros2_documentation/humble/source/Tutorials/Intermediate/Tf2/Introduction-To-Tf2.rst",
    webUrl: "https://docs.ros.org/en/humble/Tutorials/Intermediate/Tf2/Introduction-To-Tf2.html",
    license: "Apache-2.0 / CC-BY-4.0",
    chipFamily: "嵌入式Linux",
    peripheral: "ROS2/传感器",
    protocol: "ROS2/DDS",
    category: "协议速查",
    titlePrefix: "ROS 2 TF2 坐标变换与时间同步",
    tags: ["ROS2", "TF2", "Extrapolation", "坐标树", "时间戳", "导航", "SLAM"],
    maxChunks: 2,
  },
  {
    idPrefix: "os-cmsis-nvic",
    repo: "ARM-software/CMSIS_5",
    file: "CMSIS/DoxyGen/Core/src/Using.txt",
    url: "https://raw.githubusercontent.com/ARM-software/CMSIS_5/develop/CMSIS/DoxyGen/Core/src/Using.txt",
    webUrl: "https://arm-software.github.io/CMSIS_5/Core/html/index.html",
    license: "Apache-2.0",
    chipFamily: "STM32/Cortex-M",
    peripheral: "NVIC/DMA/中断",
    protocol: "Cortex-M",
    category: "错误码与崩溃",
    titlePrefix: "ARM CMSIS Cortex-M 内核与中断控制",
    tags: ["CMSIS", "Cortex-M", "STM32", "NVIC", "中断", "DMA 中断", "HardFault", "SysTick"],
    maxChunks: 3,
  },
];

// GPL / LGPL 严格只做索引与官方链接，不拉取、不打包原文
const INDEX_ONLY_SOURCES = [
  {
    id: "idx-linux-dma",
    title: "Linux 内核文档索引：DMA Engine API 与字符设备驱动",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "torvalds/linux · Documentation/driver-api/dmaengine/（GPL-2.0 仅索引）",
    content:
      "本条目为 Linux 内核官方文档索引（受 GPL-2.0 协议限制，本软件不打包原文，仅提供结构化导航与官方入口）。\n\n核心检索主题：\n- DMA Engine 客户端 API（dma_request_chan / dmaengine_prep_slave_sg / dmaengine_submit）\n- DMA 传输完成中断回调（tx->callback）与 DMA 缓存一致性（dma_map_single / dma_sync_single_for_cpu）\n- 串口 TTY 与设备树（Device Tree）节点绑定\n\n请点击下方官方链接查阅最新原版文档，或将本地 PDF/笔记导入个人知识层。",
    sourceUrl: "https://docs.kernel.org/driver-api/dmaengine/client.html",
    sourceRepo: "torvalds/linux",
    license: "GPL-2.0（仅索引引用，未打包原文）",
    version: "2026.12",
    chipFamily: "嵌入式Linux",
    peripheral: "DMA",
    protocol: "Linux驱动",
    tags: ["Linux", "DMA", "DMA 中断", "驱动", "设备树", "GPL索引"],
  },
  {
    id: "idx-arduino-core",
    title: "Arduino 核心库索引：Serial / Wire(I2C) / SPI 与外部中断",
    layer: "manual-index",
    category: "芯片手册索引",
    chapter: "arduino/ArduinoCore-avr · docs.arduino.cc（LGPL 仅索引）",
    content:
      "本条目为 Arduino 官方文档与核心库索引（受 LGPL/GPL 协议限制，本软件不打包原文，仅提供结构化导航与官方入口）。\n\n核心检索主题：\n- HardwareSerial 环形缓冲与中断收发机制\n- Wire (I2C) 主从通信、超时配置（setWireTimeout）\n- attachInterrupt() 外部中断服务例程（ISR）编写规范（volatile 变量、禁止在 ISR 中使用 delay）\n\n请通过下方官方入口查阅完整参考手册。",
    sourceUrl: "https://docs.arduino.cc/language-reference/",
    sourceRepo: "arduino/ArduinoCore-avr",
    license: "LGPL-2.1（仅索引引用，未打包原文）",
    version: "2026.12",
    chipFamily: "AVR/Arduino",
    peripheral: "UART/I2C/GPIO",
    protocol: "UART/I2C/SPI",
    tags: ["Arduino", "Serial", "Wire", "I2C", "中断", "LGPL索引"],
  },
];

function cleanRstOrMd(raw) {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\.\.\s+(?:toctree|highlight|only|raw|image|figure|include|list-table)::?[\s\S]*?(?=\n\S|\n\n|$)/g, "")
    .replace(/:(?:cpp:func|cpp:type|cpp:macro|ref|doc|component_file|idf_file|c:func|c:type):`([^`]+)`/g, "`$1`")
    .replace(/\.\.\s+code-block::\s*(\w*)/g, "```$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitSections(text, maxChunks) {
  const lines = text.split("\n");
  const sections = [];
  let curTitle = "概览";
  let curLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1] || "";
    const isMdHeading = /^#{1,3}\s+(.+)$/.test(line.trim());
    const isRstHeading =
      line.trim().length > 2 &&
      line.trim().length < 90 &&
      /^[=\-~^+#]{3,}$/.test(next.trim());

    if (isMdHeading || isRstHeading) {
      if (curLines.join("\n").trim().length > 120) {
        sections.push({ heading: curTitle, body: curLines.join("\n").trim() });
      }
      curTitle = isMdHeading
        ? line.trim().replace(/^#{1,3}\s+/, "")
        : line.trim();
      curLines = [];
      if (isRstHeading) i++;
      continue;
    }
    curLines.push(line);
  }
  if (curLines.join("\n").trim().length > 100) {
    sections.push({ heading: curTitle, body: curLines.join("\n").trim() });
  }

  return sections
    .filter((s) => s.body.length >= 120)
    .slice(0, maxChunks)
    .map((s) => ({
      heading: s.heading.slice(0, 72),
      body: s.body.slice(0, 1400),
    }));
}

async function fetchOne(src) {
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(src.url, {
        headers: { "User-Agent": "EmbeddedMentor-KB-Builder/2.3" },
      });
      if (res.ok) break;
    } catch (e) {
      if (attempt === 1) throw e;
    }
  }
  if (!res || !res.ok) {
    throw new Error(`HTTP ${res?.status ?? "ERR"} for ${src.url}`);
  }
  const raw = await res.text();
  const cleaned = cleanRstOrMd(raw);
  const sections = splitSections(cleaned, src.maxChunks);
  return sections.map((sec, idx) => ({
    id: `${src.idPrefix}-${idx + 1}`,
    title: `${src.titlePrefix}：${sec.heading}`,
    layer: "public",
    category: src.category,
    chapter: `${src.repo} · ${src.file} § ${sec.heading}`,
    content: `> 开源文档原文节选（仓库：\`${src.repo}\` · 路径：\`${src.file}\` · 协议：${src.license}）\n\n${sec.body}`,
    sourceUrl: src.webUrl,
    sourceRepo: src.repo,
    license: src.license,
    version: "2026.12-oss",
    chipFamily: src.chipFamily,
    peripheral: src.peripheral,
    protocol: src.protocol,
    tags: src.tags,
  }));
}

async function main() {
  const results = [];
  const summary = [];

  for (const src of SOURCES) {
    try {
      const docs = await fetchOne(src);
      results.push(...docs);
      summary.push(`OK  ${src.repo}/${src.file} -> ${docs.length} chunks (${src.license})`);
    } catch (err) {
      summary.push(`ERR ${src.repo}/${src.file}: ${err.message}`);
    }
  }

  results.push(...INDEX_ONLY_SOURCES);

  const outPath = path.resolve("src/data/openSourceKnowledge.json");
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2), "utf8");
  console.log(summary.join("\n"));
  console.log(`\nTotal generated entries: ${results.length} -> ${outPath}`);
}

main();
