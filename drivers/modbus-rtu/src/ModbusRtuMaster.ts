import { Device, type Transport } from '@serialpilot/driver-kit'
import {
  encodeReadHolding,
  encodeReadInput,
  encodeWriteSingle,
  encodeWriteMultiple,
  parseResponse,
  decodeReadResponse,
} from './frames.ts'
import { ModbusRequestQueue, type RequestOptions } from './ModbusRequestQueue.ts'
import { FunctionCode, makeModbusError } from './types.ts'

export interface ModbusRtuMasterOptions {
  transport: Transport
}

export class ModbusRtuMaster extends Device {
  #queue: ModbusRequestQueue

  constructor(opts: ModbusRtuMasterOptions) {
    super(opts.transport)
    this.#queue = new ModbusRequestQueue({ write: f => this.transport.write(f) })
    this.on('data', this.#onData)
  }

  async readHoldingRegisters(slave: number, addr: number, qty: number, opts: RequestOptions = {}): Promise<number[]> {
    const enc = encodeReadHolding(slave, addr, qty)
    const frame = await this.#queue.enqueue(FunctionCode.ReadHoldingRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.ReadHoldingRegisters)
    return decodeReadResponse(data)
  }

  async readInputRegisters(slave: number, addr: number, qty: number, opts: RequestOptions = {}): Promise<number[]> {
    const enc = encodeReadInput(slave, addr, qty)
    const frame = await this.#queue.enqueue(FunctionCode.ReadInputRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.ReadInputRegisters)
    return decodeReadResponse(data)
  }

  async writeSingleRegister(slave: number, addr: number, value: number, opts: RequestOptions = {}): Promise<void> {
    const enc = encodeWriteSingle(slave, addr, value)
    const frame = await this.#queue.enqueue(FunctionCode.WriteSingleRegister, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.WriteSingleRegister)
    if (data.length !== 4 || data.readUInt16BE(0) !== addr || data.readUInt16BE(2) !== value) {
      throw makeModbusError('INVALID_RESPONSE', 'write-single response did not echo the request')
    }
  }

  async writeMultipleRegisters(slave: number, addr: number, values: number[], opts: RequestOptions = {}): Promise<void> {
    const enc = encodeWriteMultiple(slave, addr, values)
    const frame = await this.#queue.enqueue(FunctionCode.WriteMultipleRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.WriteMultipleRegisters)
    if (data.length !== 4 || data.readUInt16BE(0) !== addr || data.readUInt16BE(2) !== values.length) {
      throw makeModbusError('INVALID_RESPONSE', 'write-multi response did not match request start/qty')
    }
  }

  override async close(): Promise<void> {
    this.#queue.cancelAll('CLOSED')
    await super.close()
  }

  #onData = (chunk: Buffer) => { this.#queue.handleData(chunk) }
}
