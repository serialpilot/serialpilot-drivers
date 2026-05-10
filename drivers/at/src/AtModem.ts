import { Device, LineBuffer, type Transport } from '@serialpilot/driver-kit'
import { AtCommandQueue, type EnqueueOptions } from './AtCommandQueue.ts'
import { parseCcid, parseCgsn, parseCreg, parseCsq } from './protocol.ts'
import { makeAtError } from './types.ts'
import type { AtResponse, NetworkRegistration, SignalStrength } from './types.ts'

export interface AtModemOptions {
  transport: Transport
  /** Pass true if the modem echoes commands. Default false. */
  echo?: boolean
}

export class AtModem extends Device {
  #buffer = new LineBuffer()
  #queue: AtCommandQueue

  constructor(opts: AtModemOptions) {
    super(opts.transport)
    this.#queue = new AtCommandQueue({
      write: raw => this.transport.write(raw),
      echo: opts.echo,
    })
    this.on('data', this.#onData)
  }

  async sendCommand(cmd: string, opts: EnqueueOptions = {}): Promise<AtResponse> {
    return this.#queue.enqueue(cmd, opts)
  }

  async getIdentity(): Promise<string> {
    const r = await this.#queue.enqueue('ATI')
    return r.lines.join('\n')
  }

  async getImei(): Promise<string> {
    const r = await this.#queue.enqueue('AT+CGSN')
    const imei = parseCgsn(r.lines)
    if (!imei) throw makeAtError('PARSE_FAILED', `Could not extract IMEI from response: ${r.lines.join(' | ')}`)
    return imei
  }

  async getIccid(): Promise<string> {
    const r = await this.#queue.enqueue('AT+CCID')
    const iccid = parseCcid(r.lines)
    if (!iccid) throw makeAtError('PARSE_FAILED', `Could not extract ICCID from response: ${r.lines.join(' | ')}`)
    return iccid
  }

  async getSignalStrength(): Promise<SignalStrength> {
    const r = await this.#queue.enqueue('AT+CSQ')
    for (const line of r.lines) {
      const csq = parseCsq(line)
      if (csq) return csq
    }
    throw makeAtError('PARSE_FAILED', `Could not extract +CSQ from response: ${r.lines.join(' | ')}`)
  }

  async getNetworkRegistration(): Promise<NetworkRegistration> {
    const r = await this.#queue.enqueue('AT+CREG?')
    for (const line of r.lines) {
      const creg = parseCreg(line)
      if (creg) return creg
    }
    throw makeAtError('PARSE_FAILED', `Could not extract +CREG from response: ${r.lines.join(' | ')}`)
  }

  override async close(): Promise<void> {
    this.#queue.cancelAll('CLOSED')
    await super.close()
  }

  #onData = (chunk: Buffer) => {
    const lines = this.#buffer.push(chunk)
    for (const line of lines) {
      if (this.#queue.isInFlight) {
        this.#queue.handleLine(line)
      } else {
        this.emit('urc', { line })
      }
    }
  }
}
