import type { Response } from './types.ts'

export interface BinaryCommandQueueOptions {
  write: (frame: Buffer) => Promise<void>
}

export interface EnqueueOptions {
  timeoutMs?: number
}

interface PendingItem {
  opcode: number
  frame: Buffer
  resolve: (r: Response) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout | null
}

export class BinaryCommandQueue {
  #write: (frame: Buffer) => Promise<void>
  #pending: PendingItem[] = []
  #inFlight: PendingItem | null = null

  constructor(opts: BinaryCommandQueueOptions) {
    this.#write = opts.write
  }

  enqueue(opcode: number, frame: Buffer, opts: EnqueueOptions = {}): Promise<Response> {
    return new Promise<Response>((resolve, reject) => {
      const item: PendingItem = { opcode, frame, resolve, reject, timer: null }
      if (opts.timeoutMs !== undefined) {
        item.timer = setTimeout(() => {
          // Timeout fires whether the item is in-flight or still pending.
          if (this.#inFlight === item) {
            this.#inFlight = null
            item.reject(new Error(`Command timeout after ${opts.timeoutMs}ms (opcode 0x${opcode.toString(16)})`))
            this.#pump()
            return
          }
          const idx = this.#pending.indexOf(item)
          if (idx >= 0) {
            this.#pending.splice(idx, 1)
            item.reject(new Error(`Command timeout after ${opts.timeoutMs}ms while queued (opcode 0x${opcode.toString(16)})`))
          }
        }, opts.timeoutMs)
      }
      this.#pending.push(item)
      this.#pump()
    })
  }

  handleResponse(r: Response): void {
    if (!this.#inFlight) return
    if (this.#inFlight.opcode !== r.opcode) return
    const item = this.#inFlight
    this.#inFlight = null
    if (item.timer) clearTimeout(item.timer)
    if (r.status !== 0) {
      const err = Object.assign(new Error(`ESP ROM error (opcode 0x${r.opcode.toString(16)} status 0x${r.status.toString(16)})`), { status: r.status })
      item.reject(err)
    } else {
      item.resolve(r)
    }
    this.#pump()
  }

  cancelAll(reason: string): void {
    const err = new Error(reason)
    if (this.#inFlight) {
      if (this.#inFlight.timer) clearTimeout(this.#inFlight.timer)
      this.#inFlight.reject(err)
      this.#inFlight = null
    }
    for (const item of this.#pending) {
      if (item.timer) clearTimeout(item.timer)
      item.reject(err)
    }
    this.#pending = []
  }

  #pump(): void {
    if (this.#inFlight || this.#pending.length === 0) return
    const item = this.#pending.shift()!
    this.#inFlight = item
    this.#write(item.frame).catch(err => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        if (item.timer) clearTimeout(item.timer)
        item.reject(err instanceof Error ? err : new Error(String(err)))
        this.#pump()
      }
    })
  }
}
