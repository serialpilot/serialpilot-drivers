import { appendCrc, verifyCrc } from './crc.ts'
import { FunctionCode, makeModbusError } from './types.ts'

export interface RequestEncoded {
  /** Total bytes the slave is expected to send back. `null` = derived from byteCount byte at runtime. */
  expectedResponseLength: number | null
  /** The framed request including CRC. */
  frame: Buffer
}

export function encodeReadHolding(slave: number, addr: number, qty: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.ReadHoldingRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(qty, 4)
  return { expectedResponseLength: null, frame: appendCrc(body) }
}

export function encodeReadInput(slave: number, addr: number, qty: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.ReadInputRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(qty, 4)
  return { expectedResponseLength: null, frame: appendCrc(body) }
}

export function encodeWriteSingle(slave: number, addr: number, value: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.WriteSingleRegister
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(value, 4)
  return { expectedResponseLength: 8, frame: appendCrc(body) }
}

export function encodeWriteMultiple(slave: number, addr: number, values: number[]): RequestEncoded {
  const byteCount = values.length * 2
  const body = Buffer.alloc(7 + byteCount)
  body[0] = slave
  body[1] = FunctionCode.WriteMultipleRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(values.length, 4)
  body[6] = byteCount
  for (let i = 0; i < values.length; i++) body.writeUInt16BE(values[i], 7 + i * 2)
  return { expectedResponseLength: 8, frame: appendCrc(body) }
}

export interface ParsedResponse {
  /** Function-specific data payload (with slave/fc and CRC stripped). */
  data: Buffer
}

/**
 * Parse a complete framed response. Validates CRC, slave addr, and function code.
 * Throws a typed `ModbusError` on any mismatch; returns the raw data payload on success.
 */
export function parseResponse(
  frame: Buffer,
  expectedSlave: number,
  expectedFc: number,
): ParsedResponse {
  if (frame.length < 5) {
    throw makeModbusError('INVALID_RESPONSE', `frame too short: ${frame.length} bytes`)
  }
  if (!verifyCrc(frame)) {
    throw makeModbusError('CRC_MISMATCH', 'CRC check failed')
  }
  if (frame[0] !== expectedSlave) {
    throw makeModbusError('ADDRESS_MISMATCH', `expected slave ${expectedSlave}, got ${frame[0]}`)
  }
  const fc = frame[1]
  if (fc === (expectedFc | 0x80)) {
    if (frame.length !== 5) {
      throw makeModbusError('INVALID_RESPONSE', `exception frame should be 5 bytes, got ${frame.length}`)
    }
    const code = frame[2]
    throw makeModbusError('EXCEPTION', `slave returned exception code ${code}`, code)
  }
  if (fc !== expectedFc) {
    throw makeModbusError('FUNCTION_MISMATCH', `expected FC ${expectedFc}, got ${fc}`)
  }
  return { data: frame.slice(2, frame.length - 2) }
}

export function decodeReadResponse(data: Buffer): number[] {
  if (data.length < 1) throw makeModbusError('INVALID_RESPONSE', 'read response missing byteCount')
  const byteCount = data[0]
  if (data.length !== 1 + byteCount) {
    throw makeModbusError('INVALID_RESPONSE', `byteCount ${byteCount} mismatches data length ${data.length - 1}`)
  }
  if (byteCount % 2 !== 0) {
    throw makeModbusError('INVALID_RESPONSE', `byteCount ${byteCount} not even (registers are 16-bit)`)
  }
  const regs: number[] = []
  for (let i = 1; i < data.length; i += 2) regs.push(data.readUInt16BE(i))
  return regs
}
