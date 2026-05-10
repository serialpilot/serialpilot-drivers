import { Device, type Transport } from '@serialpilot/driver-kit'
import { LineBuffer } from './lineBuffer.ts'
import { parse } from './protocol.ts'
import { FixAggregator } from './FixAggregator.ts'

export interface GpsOptions {
  transport: Transport
  fixWindowMs?: number
}

export class Gps extends Device {
  #buffer = new LineBuffer()
  #aggregator: FixAggregator
  #processing = false

  constructor(opts: GpsOptions) {
    super(opts.transport)
    this.#aggregator = new FixAggregator({ windowMs: opts.fixWindowMs ?? 1000 })
    this.on('data', this.#onData)
  }

  async start(): Promise<void> {
    this.#processing = true
  }

  async stop(): Promise<void> {
    this.#processing = false
    this.#buffer.clear()
  }

  #onData = (chunk: Buffer) => {
    if (!this.#processing) return
    const lines = this.#buffer.push(chunk)
    for (const line of lines) {
      const r = parse(line)
      if (!r.ok) {
        this.emit('parse-error', r.error)
        continue
      }
      switch (r.value.kind) {
        case 'GGA': {
          const fix = this.#aggregator.pushGga(r.value.data)
          if (fix) this.emit('fix', fix)
          break
        }
        case 'RMC': {
          const fix = this.#aggregator.pushRmc(r.value.data)
          if (fix) this.emit('fix', fix)
          break
        }
        case 'GSA':
          this.emit('gsa', r.value.data)
          break
        case 'GSV':
          this.emit('gsv', r.value.data)
          break
      }
    }
  }
}
