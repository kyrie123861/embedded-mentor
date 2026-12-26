/**
 * @file    led_config.h
 * @brief   STM32F103C8T6 流水灯演示工程 — 引脚与延时配置头
 * @note    本工程为 EmbeddedMentor 演示工程，LED 端口、引脚掩码与步进延时均可按需配置。
 */
#ifndef LED_CONFIG_H
#define LED_CONFIG_H

#include <stdint.h>

/* 演示工程可配置项：目标芯片与系统时钟 */
#define DEMO_TARGET_MCU          "STM32F103C8T6"
#define DEMO_SYSCLK_HZ           72000000UL

/* 演示工程可配置项：8 路流水灯端口与引脚（默认 PB0 ~ PB7，低电平/高电平有效可切换） */
#define LED_GPIO_PORT            GPIOB
#define LED_PIN_COUNT            8U
#define LED_ACTIVE_HIGH          1U

/* 演示工程可配置项：每步流水延时（毫秒），可在编辑器中修改并 Ctrl+S 保存验证 */
#define LED_STEP_DELAY_MS        150U

/* 演示工程可配置项：调试串口波特率 */
#define DEBUG_UART_BAUDRATE      115200U

#endif /* LED_CONFIG_H */
