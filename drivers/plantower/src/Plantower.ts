import { Device, type Transport } from '@serialpilot/driver-kit'
import { FrameParser } from './FrameParser.ts'
import { parseFrame } from './parseFrame.ts'
import type { ParseError } from './types.ts'

export interface PlantowerOptions {
  transport: Transport
}

export class Plantower extends Device {
  #parser = new FrameParser()
  #processing = false

  constructor(opts: PlantowerOptions) {
    super(opts.transport)
    this.on('data', this.#onData)
  }

  async start(): Promise<void> {
    this.#processing = true
  }

  async stop(): Promise<void> {
    this.#processing = false
    this.#parser.clear()
  }

  #onData = (chunk: Buffer) => {
    if (!this.#processing) return
    const frames = this.#parser.push(chunk)
    for (const frame of frames) {
      const r = parseFrame(frame)
      if (!r.ok) {
        this.emit('parse-error', r.error as ParseError)
        continue
      }
      if (r.kind === 'full') this.emit('reading', r.data)
      if (r.kind === 'compact') this.emit('reading-compact', r.data)
      this.emit('reading-raw', r.raw)
    }
  }
}
