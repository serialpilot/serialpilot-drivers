/**
 * Length-driven byte-stream framer for Modbus RTU responses.
 *
 * Modbus RTU has no in-frame delimiters; frame boundaries are normally inferred
 * from inter-character timing (3.5-character silence). On a USB-RS485 adapter
 * we don't see those timings reliably from userspace, so we instead determine
 * the expected total frame length from the function code and (for read
 * responses) the byteCount byte that arrives at offset 2.
 *
 * Single-frame state — Modbus RTU is strictly request/response, one in flight
 * at a time. Caller invokes `expect()` before sending each request and
 * `push()` for each inbound chunk; `push()` returns the complete frame
 * `Buffer` on the first call that closes the frame, or `null` while bytes
 * are still pending.
 */
export class FrameAccumulator {
  #expectedFc: number | null = null
  #fixedLength: number | null = null
  #buf: Buffer = Buffer.alloc(0)

  /** Set the expectation before a request goes out. */
  expect(opts: { fc: number, fixedLength: number | null }): void {
    this.#expectedFc = opts.fc
    this.#fixedLength = opts.fixedLength
    this.#buf = Buffer.alloc(0)
  }

  /** Append bytes; return the complete frame Buffer when one arrives, else null. */
  push(chunk: Buffer): Buffer | null {
    if (this.#expectedFc === null) {
      throw new Error('FrameAccumulator.push() called without prior expect()')
    }
    this.#buf = Buffer.concat([this.#buf, chunk])
    // Need at least slave + fc to determine if this is an exception response.
    if (this.#buf.length < 2) return null
    const fc = this.#buf[1]
    let totalLen: number
    if (fc === (this.#expectedFc | 0x80)) {
      // Exception: slave + fc-with-error-bit + exceptionCode + 2-byte CRC = 5
      totalLen = 5
    } else if (this.#fixedLength !== null) {
      totalLen = this.#fixedLength
    } else {
      // Read response: byteCount at offset 2, total = 3 + byteCount + 2 (CRC)
      if (this.#buf.length < 3) return null
      const byteCount = this.#buf[2]
      totalLen = 3 + byteCount + 2
    }
    if (this.#buf.length < totalLen) return null
    const frame = this.#buf.slice(0, totalLen)
    // Discard any extra bytes beyond totalLen — v0.1 treats them as garbage.
    this.#buf = Buffer.alloc(0)
    this.#expectedFc = null
    this.#fixedLength = null
    return frame
  }

  clear(): void {
    this.#expectedFc = null
    this.#fixedLength = null
    this.#buf = Buffer.alloc(0)
  }
}
