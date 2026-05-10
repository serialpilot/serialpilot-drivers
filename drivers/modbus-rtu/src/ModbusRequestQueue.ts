import { FrameAccumulator } from './FrameAccumulator.ts'
import { makeModbusError } from './types.ts'
import type { ModbusError, ModbusErrorCode } from './types.ts'

export interface ModbusRequestQueueOptions {
  write: (frame: Buffer) => Promise<void>
}

export interface RequestOptions {
  /** Defaults to 1000ms. */
  timeoutMs?: number
}

interface PendingItem {
  fc: number
  expectedFixedLen: number | null
  frame: Buffer
  opts: RequestOptions
  resolve: (frame: Buffer) => void
  reject: (err: ModbusError) => void
  timer: NodeJS.Timeout | null
}

const DEFAULT_TIMEOUT = 1000

export class ModbusRequestQueue {
  #write: (frame: Buffer) => Promise<void>
  #accumulator = new FrameAccumulator()
  #inFlight: PendingItem | null = null
  #pending: PendingItem[] = []

  constructor(opts: ModbusRequestQueueOptions) {
    this.#write = opts.write
  }

  enqueue(
    fc: number,
    frame: Buffer,
    expectedFixedLen: number | null,
    opts: RequestOptions = {},
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      this.#pending.push({
        fc, expectedFixedLen, frame, opts,
        resolve,
        reject: reject as (err: ModbusError) => void,
        timer: null,
      })
      this.#pump()
    })
  }

  /** Hand inbound bytes to the framer; resolve the in-flight promise when a frame closes. */
  handleData(chunk: Buffer): void {
    if (!this.#inFlight) return
    let frame: Buffer | null
    try {
      frame = this.#accumulator.push(chunk)
    } catch (err) {
      const item = this.#inFlight
      this.#inFlight = null
      if (item.timer) clearTimeout(item.timer)
      this.#accumulator.clear()
      item.reject(makeModbusError('INVALID_RESPONSE', err instanceof Error ? err.message : String(err)))
      this.#pump()
      return
    }
    if (frame === null) return
    const item = this.#inFlight
    this.#inFlight = null
    if (item.timer) clearTimeout(item.timer)
    item.resolve(frame)
    this.#pump()
  }

  cancelAll(reason: ModbusErrorCode): void {
    if (this.#inFlight) {
      if (this.#inFlight.timer) clearTimeout(this.#inFlight.timer)
      this.#inFlight.reject(makeModbusError(reason, `Modbus request aborted: ${reason}`))
      this.#inFlight = null
      this.#accumulator.clear()
    }
    for (const item of this.#pending) {
      item.reject(makeModbusError(reason, `Modbus request aborted: ${reason}`))
    }
    this.#pending = []
  }

  #pump(): void {
    if (this.#inFlight || this.#pending.length === 0) return
    const item = this.#pending.shift()!
    const timeoutMs = item.opts.timeoutMs ?? DEFAULT_TIMEOUT
    this.#inFlight = item
    this.#accumulator.expect({ fc: item.fc, fixedLength: item.expectedFixedLen })
    item.timer = setTimeout(() => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        this.#accumulator.clear()
        item.reject(makeModbusError('TIMEOUT', `Modbus request timed out after ${timeoutMs}ms (fc 0x${item.fc.toString(16)})`))
        this.#pump()
      }
    }, timeoutMs)
    this.#write(item.frame).catch(err => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        if (item.timer) clearTimeout(item.timer)
        this.#accumulator.clear()
        item.reject(makeModbusError('WRITE_FAILED', err instanceof Error ? err.message : String(err)))
        this.#pump()
      }
    })
  }
}
