import { RequestQueue } from '@serialpilot/driver-kit'
import { parseFinalResult } from './protocol.ts'
import { makeAtError } from './types.ts'
import type { AtResponse } from './types.ts'

export interface AtCommandQueueOptions {
  /** Called with the command + CRLF appended. */
  write: (raw: string) => Promise<void>
  /** If true, the first response line equal to the command is dropped. */
  echo?: boolean
}

export interface EnqueueOptions {
  /** Defaults to 1000ms. */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT = 1000

/**
 * AT-command queue. Mechanics live in `@serialpilot/driver-kit`'s `RequestQueue`;
 * this wrapper owns the multi-line response accumulation, optional echo
 * stripping, and final-result-code recognition.
 */
export class AtCommandQueue {
  #q = new RequestQueue<AtResponse>()
  #write: (raw: string) => Promise<void>
  #echo: boolean
  #cmd: string | null = null
  #lines: string[] = []
  #awaitingEcho = false

  constructor(opts: AtCommandQueueOptions) {
    this.#write = opts.write
    this.#echo = opts.echo ?? false
  }

  /** True while a command is awaiting its final result code. */
  get isInFlight(): boolean {
    return this.#q.inFlight > 0
  }

  enqueue(cmd: string, opts: EnqueueOptions = {}): Promise<AtResponse> {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT
    return this.#q.enqueue(async () => {
      this.#cmd = cmd
      this.#lines = []
      this.#awaitingEcho = this.#echo
      await this.#write(`${cmd}\r\n`)
    }, { timeoutMs }).catch((err: Error & { code?: string }) => {
      // Errors from rejectCurrent and cancelAll already carry .code (typed AtError).
      // Kit-originated errors (timeout, write failure) don't — translate them here.
      if (err.code !== undefined) throw err
      if (typeof err.message === 'string' && /^Request timeout/i.test(err.message)) {
        throw makeAtError('TIMEOUT', `AT command '${cmd}' timed out after ${timeoutMs}ms`)
      }
      throw makeAtError('WRITE_FAILED', err.message)
    })
  }

  /** Hand a single inbound line to the queue. Should only be called when isInFlight. */
  handleLine(line: string): void {
    if (!this.isInFlight) return
    if (this.#awaitingEcho) {
      this.#awaitingEcho = false
      if (line === this.#cmd) return
      // If the modem didn't echo what we expected, fall through and treat as info.
    }
    const final = parseFinalResult(line)
    if (!final) {
      this.#lines.push(line)
      return
    }
    if (final.kind === 'ok') {
      this.#q.resolveCurrent({ lines: this.#lines, finalResult: 'OK' })
    } else {
      const finalResult
        = final.kind === 'error'
          ? 'ERROR'
          : final.kind === 'cme'
            ? `+CME ERROR: ${final.code}`
            : `+CMS ERROR: ${final.code}`
      const code
        = final.kind === 'error'
          ? 'ERROR'
          : final.kind === 'cme'
            ? `CME:${final.code}`
            : `CMS:${final.code}`
      this.#q.rejectCurrent(makeAtError(code, `AT command '${this.#cmd}' failed: ${finalResult}`))
    }
  }

  cancelAll(reason: string): void {
    this.#q.cancelAll(makeAtError(reason, `AT command '${this.#cmd ?? ''}' aborted: ${reason}`))
  }
}
