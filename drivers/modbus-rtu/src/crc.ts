/**
 * Modbus CRC-16: polynomial 0xA001 (reflected 0x8005), initial 0xFFFF, no final XOR.
 * The CRC is appended to a frame in LSB-first byte order (Modbus convention).
 */
export function crc16Modbus(buf: Uint8Array): number {
  let crc = 0xFFFF
  for (const b of buf) {
    crc ^= b
    for (let i = 0; i < 8; i++) {
      if (crc & 1) crc = (crc >>> 1) ^ 0xA001
      else crc >>>= 1
    }
  }
  return crc
}

/** Return a Buffer = body + CRC-16 (2 bytes, LSB first). */
export function appendCrc(body: Uint8Array): Buffer {
  const crc = crc16Modbus(body)
  const out = Buffer.alloc(body.length + 2)
  Buffer.from(body).copy(out, 0)
  out.writeUInt16LE(crc, body.length)
  return out
}

/** Verify the trailing 2-byte CRC of a complete framed message. */
export function verifyCrc(frame: Uint8Array): boolean {
  if (frame.length < 3) return false
  const expected = crc16Modbus(frame.slice(0, frame.length - 2))
  const got = Buffer.from(frame).readUInt16LE(frame.length - 2)
  return expected === got
}
