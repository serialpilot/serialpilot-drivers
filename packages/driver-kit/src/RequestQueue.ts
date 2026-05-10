export interface RequestQueueOptions {
  /** Max items in flight at once. Default 1. */
  maxInFlight?: number
}

export interface EnqueueOptions {
  /** Reject the request after this many ms. Default: no timeout. */
  timeoutMs?: number
}

interface Item<TResp> {
  write: () => Promise<void>
  resolve: (v: TResp) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout | null
  isInFlight: boolean
}

/**
 * Generic request/response queue. Owns FIFO ordering, per-item timeout,
 * write-failure handling, and `cancelAll`. The driver decides when a
 * response is "complete" by calling `resolveCurrent()` / `rejectCurrent()`.
 *
 * Driver-kit's home for the pattern shared by every queue-based driver
 * (GRBL, ESP-flasher, AT, Modbus). Each driver wraps an instance of this
 * class with its own response-recognition state.
 */
export class RequestQueue<TResp> {
  #maxInFlight: number
  /** FIFO of all items: in-flight items appear before pending items in this list. */
  #items: Item<TResp>[] = []
  #inFlightCount = 0

  constructor(opts: RequestQueueOptions = {}) {
    this.#maxInFlight = opts.maxInFlight ?? 1
  }

  /** Number of items currently in flight (0 when idle). */
  get inFlight(): number {
    return this.#inFlightCount
  }

  /** Enqueue a write. Resolves with the value passed to `resolveCurrent()`. */
  enqueue(write: () => Promise<void>, opts: EnqueueOptions = {}): Promise<TResp> {
    return new Promise<TResp>((resolve, reject) => {
      const item: Item<TResp> = {
        write,
        resolve,
        reject,
        timer: null,
        isInFlight: false,
      }
      if (opts.timeoutMs !== undefined) {
        const ms = opts.timeoutMs
        item.timer = setTimeout(() => {
          if (this.#removeItem(item)) {
            item.reject(new Error(`Request timeout after ${ms}ms`))
            this.#pump()
          }
        }, ms)
      }
      this.#items.push(item)
      this.#pump()
    })
  }

  /** Resolve the oldest in-flight item with `value`. No-op if no items in flight. */
  resolveCurrent(value: TResp): void {
    const item = this.#firstInFlight()
    if (!item) return
    this.#removeItem(item)
    item.resolve(value)
    this.#pump()
  }

  /** Reject the oldest in-flight item with `err`. No-op if no items in flight. */
  rejectCurrent(err: Error): void {
    const item = this.#firstInFlight()
    if (!item) return
    this.#removeItem(item)
    item.reject(err)
    this.#pump()
  }

  /** Reject every pending and in-flight item. String reason is wrapped in an Error. */
  cancelAll(reason: string | Error): void {
    const err = reason instanceof Error ? reason : new Error(reason)
    const items = this.#items
    this.#items = []
    this.#inFlightCount = 0
    for (const item of items) {
      if (item.timer) clearTimeout(item.timer)
      item.reject(err)
    }
  }

  /** Remove an item; returns true if it was present (i.e. not already settled). */
  #removeItem(item: Item<TResp>): boolean {
    const idx = this.#items.indexOf(item)
    if (idx < 0) return false
    if (item.isInFlight) this.#inFlightCount -= 1
    if (item.timer) clearTimeout(item.timer)
    this.#items.splice(idx, 1)
    return true
  }

  #firstInFlight(): Item<TResp> | null {
    for (const item of this.#items) {
      if (item.isInFlight) return item
    }
    return null
  }

  #pump(): void {
    while (this.#inFlightCount < this.#maxInFlight) {
      const next = this.#items.find(i => !i.isInFlight)
      if (!next) return
      next.isInFlight = true
      this.#inFlightCount += 1
      next.write().catch(err => {
        if (this.#removeItem(next)) {
          next.reject(err instanceof Error ? err : new Error(String(err)))
          this.#pump()
        }
      })
    }
  }
}
