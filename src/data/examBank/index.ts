import { CH1_ARCH_QUESTIONS } from "./ch1_arch";
import { CH2_HARDWARE_QUESTIONS } from "./ch2_hardware";
import { CH3_MCU_QUESTIONS } from "./ch3_mcu";
import { CH4_RTOS_QUESTIONS } from "./ch4_rtos";
import { CH5_BUS_QUESTIONS } from "./ch5_bus";
import { CH6_LINUX_QUESTIONS } from "./ch6_linux";
import { CH7_SE_QUESTIONS } from "./ch7_se";
import { CH8_CALC_QUESTIONS } from "./ch8_calc";
import { EXAM_CHAPTERS, EXAM_TOPICS } from "./chapters";
import type { ExamQuestion } from "@/types/models";

export { EXAM_CHAPTERS, EXAM_TOPICS };

export const BUILTIN_EXAM_QUESTIONS: ExamQuestion[] = [
  ...CH1_ARCH_QUESTIONS,
  ...CH2_HARDWARE_QUESTIONS,
  ...CH3_MCU_QUESTIONS,
  ...CH4_RTOS_QUESTIONS,
  ...CH5_BUS_QUESTIONS,
  ...CH6_LINUX_QUESTIONS,
  ...CH7_SE_QUESTIONS,
  ...CH8_CALC_QUESTIONS,
];
