/**
 * @file    main.h
 * @brief   STM32F103C8T6 流水灯演示工程主头文件
 * @note    本工程为 EmbeddedMentor 演示工程，引脚定义与外设句柄可在 led_config.h 中配置。
 */
#ifndef MAIN_H
#define MAIN_H

#include <stdint.h>
#include "led_config.h"

/* 精简 HAL 兼容声明（便于演示工程独立阅读与静态分析，接入 CubeMX 生成工程时替换为 stm32f1xx_hal.h） */
#define GPIO_PIN_0               ((uint16_t)0x0001U)
#define GPIO_PIN_1               ((uint16_t)0x0002U)
#define GPIO_PIN_2               ((uint16_t)0x0004U)
#define GPIO_PIN_3               ((uint16_t)0x0008U)
#define GPIO_PIN_4               ((uint16_t)0x0010U)
#define GPIO_PIN_5               ((uint16_t)0x0020U)
#define GPIO_PIN_6               ((uint16_t)0x0040U)
#define GPIO_PIN_7               ((uint16_t)0x0080U)
#define LED_ALL_PINS_MASK        (GPIO_PIN_0 | GPIO_PIN_1 | GPIO_PIN_2 | GPIO_PIN_3 | \
                                  GPIO_PIN_4 | GPIO_PIN_5 | GPIO_PIN_6 | GPIO_PIN_7)

typedef enum {
    GPIO_PIN_RESET = 0U,
    GPIO_PIN_SET   = 1U
} GPIO_PinState;

void SystemClock_Config(void);
void MX_GPIO_Init(void);
void MX_USART1_UART_Init(void);
void LED_Flow_Step(uint8_t index);
void UART_Log(const char *msg);

#endif /* MAIN_H */
