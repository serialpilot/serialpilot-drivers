import type { ChipInfo } from './types.ts'

export const CHIP_MAGIC_REG = 0x40001000

const CHIPS: Record<number, string> = {
  0xFFF0C101: 'ESP8266',
  0x00F01D83: 'ESP32',
  0x000007C6: 'ESP32-S2',
  0x00000009: 'ESP32-S3',
  0x6921506F: 'ESP32-C3',
  0x2CE0806F: 'ESP32-C6',
}

export function identifyChip(magic: number): ChipInfo {
  return { name: CHIPS[magic >>> 0] ?? 'Unknown', magic: magic >>> 0 }
}
