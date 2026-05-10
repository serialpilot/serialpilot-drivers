import { RequestQueue } from '@serialpilot/driver-kit'

export interface CommandQueueOptions {
  write: (line: string) => Promise<void>
  maxInFlight?: number
}

export interface EnqueueOptions {
  timeoutMs?: number
}

/**
 * GRBL line-protocol queue. Sends a line via `write()`, awaits an `ok` (resolve)
 * or `error:N` (reject) response. Mechanics live in `@serialpilot/driver-kit`'s
 * generic `RequestQueue`; this wrapper only converts GRBL's recognition events
 * into `resolveCurrent` / `rejectCurrent` calls.
 */
export class CommandQueue {
  #q: RequestQueue<void>
  #write: (line: string) => Promise<void>

  constructor(opts: CommandQueueOptions) {
    this.#write = opts.write
    this.#q = new RequestQueue<void>({ maxInFlight: opts.maxInFlight ?? 1 })
  }

  enqueue(line: string, opts: EnqueueOptions = {}): Promise<void> {
    return this.#q.enqueue(() => this.#write(line), opts)
  }

  handleOk(): void {
    this.#q.resolveCurrent()
  }

  handleError(code: number, message: string): void {
    const err = Object.assign(new Error(message), { code })
    this.#q.rejectCurrent(err)
  }

  cancelAll(reason: string): void {
    this.#q.cancelAll(reason)
  }
}
