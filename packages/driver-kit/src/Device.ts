import { EventEmitter } from 'node:events'
import type { Transport } from './Transport.ts'
import type { DeviceState } from './events.ts'

export abstract class Device extends EventEmitter {
  #state: DeviceState = 'closed'
  protected readonly transport: Transport

  constructor(transport: Transport) {
    super()
    this.transport = transport
  }

  get state(): DeviceState {
    return this.#state
  }

  async open(): Promise<void> {
    // 'error' is intentionally allowed here: a failed open() is recoverable
    // by retrying, since #unwireTransport() is called in the catch.
    if (this.#state === 'open' || this.#state === 'opening') {
      throw new Error('Device is already open')
    }
    this.#setState('opening')
    this.#wireTransport()
    try {
      await this.transport.open()
      this.#setState('open')
      this.emit('open')
    } catch (err) {
      this.#unwireTransport()
      this.#setState('error')
      throw err
    }
  }

  async close(): Promise<void> {
    if (this.#state === 'closed' || this.#state === 'closing') return
    this.#setState('closing')
    try {
      await this.transport.close()
    } finally {
      this.#unwireTransport()
      this.#setState('closed')
      this.emit('close')
    }
  }

  #onTransportData = (chunk: Buffer) => { this.emit('data', chunk) }
  #onTransportError = (err: Error) => { this.emit('error', err) }
  #onTransportClose = () => {
    if (this.#state !== 'closed' && this.#state !== 'closing') {
      this.#unwireTransport()
      this.#setState('closed')
      this.emit('close')
    }
  }

  #wireTransport() {
    this.transport.on('data', this.#onTransportData)
    this.transport.on('error', this.#onTransportError)
    this.transport.on('close', this.#onTransportClose)
  }

  #unwireTransport() {
    this.transport.off('data', this.#onTransportData)
    this.transport.off('error', this.#onTransportError)
    this.transport.off('close', this.#onTransportClose)
  }

  #setState(next: DeviceState) {
    this.#state = next
    this.emit('state', next)
  }
}
