import { EventEmitter } from 'node:events'
import { SerialPilot } from 'serialpilot'
import type { Transport } from '@serialpilot/driver-kit'

/**
 * Adapt a `SerialPilot` (callback-style API) to the promise-based `Transport`
 * interface that `@serialpilot/driver-*` packages expect. Keeps examples readable
 * without forcing driver-kit to take a runtime dependency on the core toolkit.
 */
export function serialPilotTransport(opts: { path: string, baudRate: number }): Transport {
  const port = new SerialPilot({ path: opts.path, baudRate: opts.baudRate, autoOpen: false })
  const emitter = new EventEmitter() as EventEmitter & Transport

  const transport: Transport = Object.assign(emitter, {
    get isOpen() { return port.isOpen },
    open() {
      return new Promise<void>((resolve, reject) => {
        port.open(err => err ? reject(err) : resolve())
      })
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        port.close(err => err ? reject(err) : resolve())
      })
    },
    write(data: Uint8Array | string) {
      return new Promise<void>((resolve, reject) => {
        port.write(data as Buffer | string, err => err ? reject(err) : resolve())
      })
    },
    setSignals(signals: { dtr?: boolean, rts?: boolean }) {
      return new Promise<void>((resolve, reject) => {
        port.set(signals, err => err ? reject(err) : resolve())
      })
    },
  })

  port.on('data', (chunk: Buffer) => emitter.emit('data', chunk))
  port.on('error', (err: Error) => emitter.emit('error', err))
  port.on('close', () => emitter.emit('close'))

  return transport
}
