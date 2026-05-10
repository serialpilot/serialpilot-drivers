import { RequestQueue } from '@serialpilot/driver-kit'
import type { Response } from './types.ts'

export interface BinaryCommandQueueOptions {
  write: (frame: Buffer) => Promise<void>
}

export interface EnqueueOptions {
  timeoutMs?: number
}

/**
 * ESP ROM bootloader request/response queue. Mechanics live in the kit's
 * `RequestQueue`; this wrapper owns opcode-match recognition: responses with
 * an opcode that doesn't match the in-flight request are silently dropped
 * (they may be spontaneous frames; the caller does not retry).
 */
export class BinaryCommandQueue {
  #q = new RequestQueue<Response>()
  #write: (frame: Buffer) => Promise<void>
  #expectedOpcode: number | null = null

  constructor(opts: BinaryCommandQueueOptions) {
    this.#write = opts.write
  }

  enqueue(opcode: number, frame: Buffer, opts: EnqueueOptions = {}): Promise<Response> {
    return this.#q.enqueue(async () => {
      this.#expectedOpcode = opcode
      await this.#write(frame)
    }, opts)
  }

  handleResponse(r: Response): void {
    if (this.#expectedOpcode === null || r.opcode !== this.#expectedOpcode) return
    this.#expectedOpcode = null
    if (r.status !== 0) {
      const err = Object.assign(
        new Error(`ESP ROM error (opcode 0x${r.opcode.toString(16)} status 0x${r.status.toString(16)})`),
        { status: r.status },
      )
      this.#q.rejectCurrent(err)
    } else {
      this.#q.resolveCurrent(r)
    }
  }

  cancelAll(reason: string): void {
    this.#expectedOpcode = null
    this.#q.cancelAll(reason)
  }
}
