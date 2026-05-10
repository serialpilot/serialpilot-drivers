import { Device, type Transport } from '@serialpilot/driver-kit'
import { slipEncode, SlipDecoder } from './slip.ts'
import { encodeRequest, parseResponse, dataChecksum } from './frames.ts'
import { BinaryCommandQueue } from './BinaryCommandQueue.ts'
import { CHIP_MAGIC_REG, identifyChip } from './chips.ts'
import { Opcode } from './types.ts'
import type { ChipInfo, FlashParams } from './types.ts'

export interface EspFlasherOptions {
  transport: Transport
  /** Default 1024. */
  blockSize?: number
}

export class EspFlasher extends Device {
  #decoder = new SlipDecoder()
  #queue: BinaryCommandQueue
  #blockSize: number

  constructor(opts: EspFlasherOptions) {
    super(opts.transport)
    this.#blockSize = opts.blockSize ?? 1024
    this.#queue = new BinaryCommandQueue({
      write: frame => this.transport.write(slipEncode(frame)),
    })
    this.on('data', this.#onData)
  }

  async enterBootloader(): Promise<void> {
    if (typeof this.transport.setSignals !== 'function') {
      throw new Error('transport does not support setSignals; cannot drive DTR/RTS')
    }
    // Classic ESP auto-reset: assert reset, set GPIO0 low, release reset, then release GPIO0.
    await this.transport.setSignals({ rts: true, dtr: false })
    await new Promise(r => setTimeout(r, 100))
    await this.transport.setSignals({ rts: false, dtr: true })
    await new Promise(r => setTimeout(r, 50))
    await this.transport.setSignals({ dtr: false })
  }

  async sync(): Promise<void> {
    const data = Buffer.concat([
      Buffer.from([0x07, 0x07, 0x12, 0x20]),
      Buffer.alloc(32, 0x55),
    ])
    const frame = encodeRequest(Opcode.SYNC, data)
    await this.#queue.enqueue(Opcode.SYNC, frame, { timeoutMs: 1000 })
  }

  async chipDetect(): Promise<ChipInfo> {
    const data = Buffer.alloc(4)
    data.writeUInt32LE(CHIP_MAGIC_REG >>> 0, 0)
    const frame = encodeRequest(Opcode.READ_REG, data)
    const r = await this.#queue.enqueue(Opcode.READ_REG, frame, { timeoutMs: 1000 })
    const chip = identifyChip(r.value)
    this.emit('chip', chip)
    return chip
  }

  async eraseFlash(): Promise<void> {
    const data = Buffer.alloc(16)
    data.writeUInt32LE(0, 0)
    data.writeUInt32LE(0, 4)
    data.writeUInt32LE(this.#blockSize, 8)
    data.writeUInt32LE(0, 12)
    const frame = encodeRequest(Opcode.FLASH_BEGIN, data)
    await this.#queue.enqueue(Opcode.FLASH_BEGIN, frame, { timeoutMs: 5000 })
  }

  async flash(params: FlashParams): Promise<void> {
    const blockSize = params.blockSize ?? this.#blockSize
    const total = params.data.length
    const numBlocks = Math.ceil(total / blockSize)

    const beginData = Buffer.alloc(16)
    beginData.writeUInt32LE(total, 0)
    beginData.writeUInt32LE(numBlocks, 4)
    beginData.writeUInt32LE(blockSize, 8)
    beginData.writeUInt32LE(params.offset >>> 0, 12)
    await this.#queue.enqueue(Opcode.FLASH_BEGIN, encodeRequest(Opcode.FLASH_BEGIN, beginData), { timeoutMs: 5000 })

    let written = 0
    for (let i = 0; i < numBlocks; i++) {
      const start = i * blockSize
      const end = Math.min(start + blockSize, total)
      const block = params.data.slice(start, end)
      const padded = block.length === blockSize ? block : Buffer.concat([block, Buffer.alloc(blockSize - block.length, 0xFF)])
      const dataField = Buffer.alloc(16 + padded.length)
      dataField.writeUInt32LE(padded.length, 0)
      dataField.writeUInt32LE(i, 4)
      dataField.writeUInt32LE(0, 8)
      dataField.writeUInt32LE(0, 12)
      padded.copy(dataField, 16)
      const checksum = dataChecksum(padded)
      const frame = encodeRequest(Opcode.FLASH_DATA, dataField, checksum)
      await this.#queue.enqueue(Opcode.FLASH_DATA, frame, { timeoutMs: 3000 })
      written += end - start
      const progress = { written, total }
      this.emit('progress', progress)
      params.onProgress?.(progress)
    }

    const endData = Buffer.alloc(4)
    endData.writeUInt32LE(0, 0)
    await this.#queue.enqueue(Opcode.FLASH_END, encodeRequest(Opcode.FLASH_END, endData), { timeoutMs: 1000 })
  }

  async reset(): Promise<void> {
    const endData = Buffer.alloc(4)
    endData.writeUInt32LE(1, 0)
    await this.#queue.enqueue(Opcode.FLASH_END, encodeRequest(Opcode.FLASH_END, endData), { timeoutMs: 1000 })
  }

  override async close(): Promise<void> {
    this.#queue.cancelAll('device closed')
    await super.close()
  }

  #onData = (chunk: Buffer) => {
    const frames = this.#decoder.push(chunk)
    for (const frame of frames) {
      const r = parseResponse(frame)
      if (!r) {
        this.emit('parse-error', { reason: 'invalid response frame', frame })
        continue
      }
      this.#queue.handleResponse(r)
    }
  }
}
