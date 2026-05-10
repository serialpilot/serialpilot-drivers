import { parseFinalResult } from './protocol.ts'
import { makeAtError } from './types.ts'
import type { AtError, AtResponse } from './types.ts'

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

interface PendingItem {
  cmd: string
  resolve: (r: AtResponse) => void
  reject: (err: AtError) => void
  timeoutMs: number
  timer: NodeJS.Timeout | null
  /** Lines collected after echo strip (or all lines if echo:false). */
  lines: string[]
  /** Whether we still need to consume the echoed command line. */
  awaitingEcho: boolean
}

const DEFAULT_TIMEOUT = 1000

export class AtCommandQueue {
  #write: (raw: string) => Promise<void>
  #echo: boolean
  #pending: PendingItem[] = []
  #inFlight: PendingItem | null = null

  constructor(opts: AtCommandQueueOptions) {
    this.#write = opts.write
    this.#echo = opts.echo ?? false
  }

  /** True while a command is awaiting its final result code. */
  get isInFlight(): boolean {
    return this.#inFlight !== null
  }

  enqueue(cmd: string, opts: EnqueueOptions = {}): Promise<AtResponse> {
    return new Promise<AtResponse>((resolve, reject) => {
      const item: PendingItem = {
        cmd,
        resolve,
        reject: reject as (err: AtError) => void,
        timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT,
        timer: null,
        lines: [],
        awaitingEcho: this.#echo,
      }
      this.#pending.push(item)
      this.#pump()
    })
  }

  /** Hand a single inbound line to the queue. Should only be called when isInFlight. */
  handleLine(line: string): void {
    const item = this.#inFlight
    if (!item) return
    if (item.awaitingEcho) {
      // First non-empty line after the write should be the echoed command.
      item.awaitingEcho = false
      if (line === item.cmd) return
      // If the modem didn't echo what we expected, treat this line as info.
    }
    const final = parseFinalResult(line)
    if (!final) {
      item.lines.push(line)
      return
    }
    if (item.timer) clearTimeout(item.timer)
    this.#inFlight = null
    if (final.kind === 'ok') {
      item.resolve({ lines: item.lines, finalResult: 'OK' })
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
      item.reject(makeAtError(code, `AT command '${item.cmd}' failed: ${finalResult}`))
    }
    this.#pump()
  }

  cancelAll(reason: string): void {
    if (this.#inFlight) {
      if (this.#inFlight.timer) clearTimeout(this.#inFlight.timer)
      this.#inFlight.reject(makeAtError(reason, `AT command '${this.#inFlight.cmd}' aborted: ${reason}`))
      this.#inFlight = null
    }
    for (const item of this.#pending) {
      item.reject(makeAtError(reason, `AT command '${item.cmd}' aborted: ${reason}`))
    }
    this.#pending = []
  }

  #pump(): void {
    if (this.#inFlight || this.#pending.length === 0) return
    const item = this.#pending.shift()!
    this.#inFlight = item
    item.timer = setTimeout(() => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        item.reject(makeAtError('TIMEOUT', `AT command '${item.cmd}' timed out after ${item.timeoutMs}ms`))
        this.#pump()
      }
    }, item.timeoutMs)
    this.#write(`${item.cmd}\r\n`).catch(err => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        if (item.timer) clearTimeout(item.timer)
        item.reject(makeAtError('WRITE_FAILED', err instanceof Error ? err.message : String(err)))
        this.#pump()
      }
    })
  }
}
