import { RequestQueue } from '@serialpilot/driver-kit'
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

const DEFAULT_TIMEOUT = 1000

/**
 * Modbus RTU request queue. Mechanics live in `@serialpilot/driver-kit`'s
 * `RequestQueue`; this wrapper owns the length-driven `FrameAccumulator`
 * and translates kit-originated errors into typed `ModbusError` values.
 */
export class ModbusRequestQueue {
  #q = new RequestQueue<Buffer>()
  #write: (frame: Buffer) => Promise<void>
  #accumulator = new FrameAccumulator()

  constructor(opts: ModbusRequestQueueOptions) {
    this.#write = opts.write
  }

  enqueue(
    fc: number,
    frame: Buffer,
    expectedFixedLen: number | null,
    opts: RequestOptions = {},
  ): Promise<Buffer> {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT
    return this.#q.enqueue(async () => {
      this.#accumulator.expect({ fc, fixedLength: expectedFixedLen })
      await this.#write(frame)
    }, { timeoutMs }).catch((err: Error & { code?: string }) => {
      if (err.code !== undefined) throw err
      if (typeof err.message === 'string' && /^Request timeout/i.test(err.message)) {
        throw makeModbusError(
          'TIMEOUT',
          `Modbus request timed out after ${timeoutMs}ms (fc 0x${fc.toString(16)})`,
        )
      }
      throw makeModbusError('WRITE_FAILED', err.message)
    })
  }

  /** Hand inbound bytes to the framer; resolve the in-flight promise when a frame closes. */
  handleData(chunk: Buffer): void {
    if (!this.#q.inFlight) return
    let frame: Buffer | null
    try {
      frame = this.#accumulator.push(chunk)
    } catch (err) {
      this.#accumulator.clear()
      this.#q.rejectCurrent(makeModbusError(
        'INVALID_RESPONSE',
        err instanceof Error ? err.message : String(err),
      ))
      return
    }
    if (frame === null) return
    this.#q.resolveCurrent(frame)
  }

  cancelAll(reason: ModbusErrorCode): void {
    this.#accumulator.clear()
    this.#q.cancelAll(makeModbusError(reason, `Modbus request aborted: ${reason}`) as ModbusError)
  }
}
