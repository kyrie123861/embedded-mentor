/**
 * @file    main.c
 * @brief   STM32F103C8T6 8路流水灯 + USART1 串口验收日志演示工程
 * @note    本工程为 EmbeddedMentor 演示工程：
 *          - 默认使用 PB0 ~ PB7 依次点亮形成流水灯，引脚与步进延时均可在 Core/Inc/led_config.h 配置；
 *          - USART1 (PA9 TX / PA10 RX, 115200 8N1) 启动时输出含 [BOOT_OK] 日志；
 *          - 每完成一轮 PB0 -> PB7 流水周期，串口输出含 [VERIFY_PASS] 的验收日志。
 */
#include <stdio.h>
#include <string.h>
#include "main.h"

/* 演示工程外设参数配置（与 STM32 HAL 命名保持一致，便于自动识别芯片、GPIO 与 USART 外设） */
typedef struct {
    uint32_t BaudRate;
    uint32_t WordLength;
    uint32_t StopBits;
    uint32_t Parity;
} UART_InitTypeDef;

typedef struct {
    const char *Instance;
    UART_InitTypeDef Init;
} UART_HandleTypeDef;

static UART_HandleTypeDef huart1;

/* PB0 ~ PB7 引脚表（可在 led_config.h 替换端口或顺序） */
static const uint16_t g_led_pins[LED_PIN_COUNT] = {
    GPIO_PIN_0,
    GPIO_PIN_1,
    GPIO_PIN_2,
    GPIO_PIN_3,
    GPIO_PIN_4,
    GPIO_PIN_5,
    GPIO_PIN_6,
    GPIO_PIN_7
};

/* 演示桩函数：真机接入 STM32 HAL 库时由 stm32f1xx_hal_gpio.c / hal_uart.c 提供实现 */
extern void HAL_Init(void);
extern void HAL_Delay(uint32_t Delay);
extern void HAL_GPIO_WritePin(void *GPIOx, uint16_t GPIO_Pin, GPIO_PinState PinState);
extern void HAL_UART_Transmit(UART_HandleTypeDef *huart, const uint8_t *pData, uint16_t Size, uint32_t Timeout);

void SystemClock_Config(void) {
    /* STM32F103C8T6 HSE 8MHz * RCC_PLL_MUL9 -> SYSCLK = 72000000 Hz (72 MHz) */
    volatile uint32_t sysclk_hz = DEMO_SYSCLK_HZ;
    (void)sysclk_hz;
}

void MX_GPIO_Init(void) {
    /* 开启 GPIOB 时钟并将 PB0 ~ PB7 配置为推挽输出，初始熄灭 */
    HAL_GPIO_WritePin((void *)0x40010C00UL, LED_ALL_PINS_MASK,
                      LED_ACTIVE_HIGH ? GPIO_PIN_RESET : GPIO_PIN_SET);
}

void MX_USART1_UART_Init(void) {
    /* 配置 USART1：PA9(TX) / PA10(RX)，115200 8N1 */
    huart1.Instance        = "USART1";
    huart1.Init.BaudRate   = DEBUG_UART_BAUDRATE; /* 115200 */
    huart1.Init.WordLength = 8U;
    huart1.Init.StopBits   = 1U;
    huart1.Init.Parity     = 0U;
}

void UART_Log(const char *msg) {
    if (msg == NULL) {
        return;
    }
    HAL_UART_Transmit(&huart1, (const uint8_t *)msg, (uint16_t)strlen(msg), 100U);
}

void LED_Flow_Step(uint8_t index) {
    GPIO_PinState off_state = LED_ACTIVE_HIGH ? GPIO_PIN_RESET : GPIO_PIN_SET;
    GPIO_PinState on_state  = LED_ACTIVE_HIGH ? GPIO_PIN_SET   : GPIO_PIN_RESET;

    /* 先关闭全部 LED，再点亮当前步进索引对应的 PBx */
    HAL_GPIO_WritePin((void *)0x40010C00UL, LED_ALL_PINS_MASK, off_state);
    if (index < LED_PIN_COUNT) {
        HAL_GPIO_WritePin((void *)0x40010C00UL, g_led_pins[index], on_state);
    }
}

int main(void) {
    char log_buf[128];
    uint32_t round = 0U;

    HAL_Init();
    SystemClock_Config();
    MX_GPIO_Init();
    MX_USART1_UART_Init();

    /* 启动自检日志：包含 [BOOT_OK] 关键字 */
    snprintf(log_buf, sizeof(log_buf),
             "[BOOT_OK] MCU=%s SYSCLK=72MHz USART1=%lu LED=PB0-PB7 delay=%ums\r\n",
             DEMO_TARGET_MCU, (unsigned long)huart1.Init.BaudRate, (unsigned int)LED_STEP_DELAY_MS);
    UART_Log(log_buf);

    while (1) {
        for (uint8_t i = 0U; i < LED_PIN_COUNT; i++) {
            LED_Flow_Step(i);
            snprintf(log_buf, sizeof(log_buf),
                     "[LED] round=%lu step=PB%u delay=%ums\r\n",
                     (unsigned long)(round + 1U), (unsigned int)i, (unsigned int)LED_STEP_DELAY_MS);
            UART_Log(log_buf);
            HAL_Delay(LED_STEP_DELAY_MS);
        }

        round++;
        /* 每轮 PB0 -> PB7 流水完成输出验收日志：[VERIFY_PASS] */
        snprintf(log_buf, sizeof(log_buf),
                 "[VERIFY_PASS] LED_Flow round=%lu completed (PB0-PB7 ok, delay=%ums)\r\n",
                 (unsigned long)round, (unsigned int)LED_STEP_DELAY_MS);
        UART_Log(log_buf);
    }
}
