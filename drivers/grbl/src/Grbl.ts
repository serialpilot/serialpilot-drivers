import { Device, type Transport } from '@serialpilot/driver-kit'
import { LineBuffer } from './lineBuffer.ts'
import { classify } from './protocol.ts'
import { CommandQueue } from './CommandQueue.ts'
import type { Status } from './types.ts'

export interface GrblOptions {
  transport: Transport
  /** Max commands in flight. Default 1. */
  maxInFlight?: number
}

export interface JogParams {
  x?: number
  y?: number
  z?: number
  feed: number
}

export class Grbl extends Device {
  #buffer = new LineBuffer()
  #queue: CommandQueue
  #pollTimer: NodeJS.Timeout | null = null
  #pendingStatus: { resolve: (s: Status) => void, reject: (err: Error) => void }[] = []

  constructor(opts: GrblOptions) {
    super(opts.transport)
    this.#queue = new CommandQueue({
      write: line => this.transport.write(line),
      maxInFlight: opts.maxInFlight ?? 1,
    })
    this.on('data', this.#onData)
  }

  async home(): Promise<void> {
    return this.#queue.enqueue('$H\n')
  }

  async jog(params: JogParams): Promise<void> {
    const axes: string[] = []
    if (params.x !== undefined) axes.push(`X${params.x}`)
    if (params.y !== undefined) axes.push(`Y${params.y}`)
    if (params.z !== undefined) axes.push(`Z${params.z}`)
    if (axes.length === 0) {
      throw new Error('jog() requires at least one of x, y, or z')
    }
    return this.#queue.enqueue(`$J=G91 ${axes.join(' ')} F${params.feed}\n`)
  }

  async streamGcode(lines: AsyncIterable<string>): Promise<void> {
    for await (const raw of lines) {
      const line = raw.endsWith('\n') ? raw : raw + '\n'
      await this.#queue.enqueue(line)
    }
  }

  feedHold(): void {
    void this.transport.write('!')
  }

  cycleStart(): void {
    void this.transport.write('~')
  }

  async softReset(): Promise<void> {
    this.#queue.cancelAll('soft reset')
    await this.transport.write('\x18')
  }

  async getStatus(): Promise<Status> {
    return new Promise<Status>((resolve, reject) => {
      this.#pendingStatus.push({ resolve, reject })
      this.transport.write('?').catch(reject)
    })
  }

  pollStatus(intervalMs: number): void {
    if (this.#pollTimer) {
      clearInterval(this.#pollTimer)
      this.#pollTimer = null
    }
    if (intervalMs > 0) {
      this.#pollTimer = setInterval(() => {
        void this.transport.write('?').catch(() => { /* surfaces via 'error' event */ })
      }, intervalMs)
    }
  }

  override async close(): Promise<void> {
    if (this.#pollTimer) {
      clearInterval(this.#pollTimer)
      this.#pollTimer = null
    }
    this.#queue.cancelAll('device closed')
    const closeErr = new Error('device closed')
    while (this.#pendingStatus.length > 0) {
      const p = this.#pendingStatus.shift()!
      p.reject(closeErr)
    }
    await super.close()
  }

  #onData = (chunk: Buffer) => {
    const lines = this.#buffer.push(chunk)
    for (const line of lines) {
      const c = classify(line)
      switch (c.kind) {
        case 'ok':
          this.#queue.handleOk()
          break
        case 'error':
          this.#queue.handleError(c.code, c.message)
          this.emit('command-error', { code: c.code, message: c.message })
          break
        case 'status': {
          this.emit('status', c.data)
          while (this.#pendingStatus.length > 0) {
            const p = this.#pendingStatus.shift()!
            p.resolve(c.data)
          }
          break
        }
        case 'alarm':
          this.emit('alarm', { code: c.code, message: c.message })
          break
        case 'feedback':
          this.emit('feedback', { message: c.message })
          break
        case 'unknown':
          this.emit('parse-error', { reason: 'unknown line', line: c.line })
          break
      }
    }
  }
}
