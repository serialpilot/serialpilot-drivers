const START_BYTE_1 = 0x42
const START_BYTE_2 = 0x4D

export class FrameParser {
  #buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    this.#buf = Buffer.concat([this.#buf, chunk])
    const frames: Buffer[] = []
    while (this.#buf.length >= 4) {
      const startIdx = this.#findStart()
      if (startIdx === -1) {
        this.#buf = Buffer.alloc(0)
        return frames
      }
      if (startIdx > 0) {
        this.#buf = this.#buf.subarray(startIdx)
      }
      if (this.#buf.length < 4) break
      const frameLength = this.#buf.readUInt16BE(2)
      const totalLen = 4 + frameLength
      if (this.#buf.length < totalLen) break
      const candidate = this.#buf.subarray(0, totalLen)
      if (validateChecksum(candidate)) {
        frames.push(Buffer.from(candidate))
      }
      this.#buf = this.#buf.subarray(totalLen)
    }
    return frames
  }

  clear(): void {
    this.#buf = Buffer.alloc(0)
  }

  #findStart(): number {
    for (let i = 0; i < this.#buf.length - 1; i++) {
      if (this.#buf[i] === START_BYTE_1 && this.#buf[i + 1] === START_BYTE_2) {
        return i
      }
    }
    return -1
  }
}

function validateChecksum(buf: Buffer): boolean {
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  const expected = buf.readUInt16BE(buf.length - 2)
  return (sum & 0xFFFF) === expected
}
