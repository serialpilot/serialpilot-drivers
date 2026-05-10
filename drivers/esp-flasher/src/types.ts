export const enum Opcode {
  FLASH_BEGIN = 0x02,
  FLASH_DATA = 0x03,
  FLASH_END = 0x04,
  SYNC = 0x08,
  READ_REG = 0x0A,
}

export interface Request {
  opcode: number
  data: Buffer
  checksum?: number
}

export interface Response {
  opcode: number
  length: number
  /** Value field (4 bytes LE). For READ_REG this is the register value. */
  value: number
  data: Buffer
  /** Status: 0 = success, non-zero = ROM failure code */
  status: number
}

export interface ChipInfo {
  name: string
  magic: number
}

export interface Progress {
  written: number
  total: number
}

export interface FlashParams {
  offset: number
  data: Buffer
  /** Block size, default 1024 bytes. */
  blockSize?: number
  onProgress?: (p: Progress) => void
}
