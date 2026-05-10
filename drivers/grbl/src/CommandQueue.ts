export interface CommandQueueOptions {
  write: (line: string) => Promise<void>
  maxInFlight?: number
}

export interface EnqueueOptions {
  timeoutMs?: number
}

interface PendingItem {
  line: string
  resolve: () => void
  reject: (err: Error) => void
  timeoutMs: number | undefined
  timer: NodeJS.Timeout | null
}

export class CommandQueue {
  #write: (line: string) => Promise<void>
  #maxInFlight: number
  #pending: PendingItem[] = []
  #inFlight: PendingItem[] = []

  constructor(opts: CommandQueueOptions) {
    this.#write = opts.write
    this.#maxInFlight = opts.maxInFlight ?? 1
  }

  enqueue(line: string, opts: EnqueueOptions = {}): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const item: PendingItem = {
        line, resolve, reject,
        timeoutMs: opts.timeoutMs,
        timer: null,
      }
      this.#pending.push(item)
      this.#pump()
    })
  }

  handleOk(): void {
    const item = this.#inFlight.shift()
    if (!item) return
    if (item.timer) clearTimeout(item.timer)
    item.resolve()
    this.#pump()
  }

  handleError(code: number, message: string): void {
    const item = this.#inFlight.shift()
    if (!item) return
    if (item.timer) clearTimeout(item.timer)
    const err = Object.assign(new Error(message), { code })
    item.reject(err)
    this.#pump()
  }

  cancelAll(reason: string): void {
    const err = new Error(reason)
    for (const item of this.#inFlight) {
      if (item.timer) clearTimeout(item.timer)
      item.reject(err)
    }
    for (const item of this.#pending) {
      item.reject(err)
    }
    this.#inFlight = []
    this.#pending = []
  }

  #pump(): void {
    while (this.#inFlight.length < this.#maxInFlight && this.#pending.length > 0) {
      const item = this.#pending.shift()!
      this.#inFlight.push(item)
      if (item.timeoutMs !== undefined) {
        item.timer = setTimeout(() => {
          const idx = this.#inFlight.indexOf(item)
          if (idx >= 0) {
            this.#inFlight.splice(idx, 1)
            item.reject(new Error(`Command timeout after ${item.timeoutMs}ms: ${item.line.trim()}`))
            this.#pump()
          }
        }, item.timeoutMs)
      }
      this.#write(item.line).catch(err => {
        const idx = this.#inFlight.indexOf(item)
        if (idx >= 0) {
          this.#inFlight.splice(idx, 1)
          if (item.timer) clearTimeout(item.timer)
          item.reject(err instanceof Error ? err : new Error(String(err)))
          this.#pump()
        }
      })
    }
  }
}
