import type { Response } from './types.ts'

export function encodeRequest(opcode: number, data: Buffer, checksum: number = 0): Buffer {
  const out = Buffer.alloc(8 + data.length)
  out[0] = 0x00
  out[1] = opcode
  out.writeUInt16LE(data.length, 2)
  out.writeUInt32LE(checksum >>> 0, 4)
  data.copy(out, 8)
  return out
}

export function dataChecksum(data: Buffer): number {
  let cs = 0xEF
  for (const b of data) cs ^= b
  return cs
}

export function parseResponse(frame: Buffer): Response | null {
  if (frame.length < 10) return null
  if (frame[0] !== 0x01) return null
  const opcode = frame[1]
  const length = frame.readUInt16LE(2)
  const value = frame.readUInt32LE(4)
  const data = frame.slice(8)
  if (data.length !== length) return null
  if (data.length < 2) return null
  const status = data[data.length - 1]
  return { opcode, length, value, data, status }
}
