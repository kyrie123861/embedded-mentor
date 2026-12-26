# EmbeddedMentor 演示工程 — STM32F103C8T6 8路流水灯 (LED_Flow)
cmake_minimum_required(VERSION 3.20)
project(LED_Flow C)

set(CMAKE_C_STANDARD 11)
set(MCU_TARGET "STM32F103C8T6")

add_executable(LED_Flow.elf
    Core/Src/main.c
)

target_include_directories(LED_Flow.elf PRIVATE
    Core/Inc
)

target_compile_definitions(LED_Flow.elf PRIVATE
    STM32F103C8T6
    USE_HAL_DRIVER
)
