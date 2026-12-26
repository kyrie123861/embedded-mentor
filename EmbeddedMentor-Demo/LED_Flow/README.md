# LED_Flow — STM32 8 路流水灯演示工程

> 本工程为 **EmbeddedMentor** 最小演示工程，用于演示工程自动识别、代码编辑保存、串口日志机器判卷、专家问答与计划/里程碑联动。所有引脚与延时参数均可在 `Core/Inc/led_config.h` 中配置。

## 目录结构
- `Core/Inc/led_config.h`：芯片型号、端口掩码、步进延时（`LED_STEP_DELAY_MS`，默认 `150U` ms）与波特率配置
- `Core/Inc/main.h`：引脚常量与函数声明
- `Core/Src/main.c`：PB0–PB7 流水灯主循环与 USART1 验收日志输出
- `CMakeLists.txt` / `LED_Flow.ioc`：工程构建与芯片/引脚配置文件

## 硬件接线与引脚说明（STM32F103C8T6）

| 功能 | MCU 引脚 | 外设 / 说明 |
| --- | --- | --- |
| LED0 ~ LED7 | `PB0` ~ `PB7` | 推挽输出，串联 330Ω 限流电阻接 LED（默认高电平有效，可改 `LED_ACTIVE_HIGH`） |
| 调试串口 TX | `PA9` (`USART1_TX`) | 接 USB-TTL 模块 RX，115200 8N1 |
| 调试串口 RX | `PA10` (`USART1_RX`) | 接 USB-TTL 模块 TX，115200 8N1 |
| 共地 | `GND` | MCU GND 与 USB-TTL GND 共地 |

## 期望串口日志格式（115200 8N1）
```text
[BOOT_OK] MCU=STM32F103C8T6 SYSCLK=72MHz USART1=115200 LED=PB0-PB7 delay=150ms
[LED] round=1 step=PB0 delay=150ms
[LED] round=1 step=PB1 delay=150ms
[LED] round=1 step=PB2 delay=150ms
[LED] round=1 step=PB3 delay=150ms
[LED] round=1 step=PB4 delay=150ms
[LED] round=1 step=PB5 delay=150ms
[LED] round=1 step=PB6 delay=150ms
[LED] round=1 step=PB7 delay=150ms
[VERIFY_PASS] LED_Flow round=1 completed (PB0-PB7 ok, delay=150ms)
```
