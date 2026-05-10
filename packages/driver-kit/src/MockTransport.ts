import { EventEmitter } from 'node:events'
import type { Transport } from './Transport.ts'

export class MockTransport extends EventEmitter implements Transport {
  #open = false
  readonly writeLog: Buffer[] = []
  readonly signalsLog: { dtr?: boolean, rts?: boolean }[] = []

  get isOpen(): boolean {
    return this.#open
  }

  async open(): Promise<void> {
    this.#open = true
  }

  async close(): Promise<void> {
    this.#open = false
    this.emit('close')
  }

  async write(data: Uint8Array | string): Promise<void> {
    if (!this.#open) throw new Error('MockTransport is not open')
    const buf = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data)
    this.writeLog.push(buf)
  }

  inject(chunk: Buffer): void {
    if (!this.#open) throw new Error('MockTransport is not open')
    this.emit('data', chunk)
  }

  injectError(err: Error): void {
    this.emit('error', err)
  }

  async setSignals(opts: { dtr?: boolean, rts?: boolean }): Promise<void> {
    this.signalsLog.push({ ...opts })
  }

  clearWriteLog(): void {
    this.writeLog.length = 0
  }
}
