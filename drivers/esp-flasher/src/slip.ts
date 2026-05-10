const END = 0xC0
const ESC = 0xDB
const ESC_END = 0xDC
const ESC_ESC = 0xDD

export function slipEncode(data: Buffer): Buffer {
  const out: number[] = [END]
  for (const b of data) {
    if (b === END) {
      out.push(ESC, ESC_END)
    } else if (b === ESC) {
      out.push(ESC, ESC_ESC)
    } else {
      out.push(b)
    }
  }
  out.push(END)
  return Buffer.from(out)
}

export class SlipDecoder {
  #buf: number[] = []
  #inFrame = false
  #escape = false

  push(chunk: Buffer): Buffer[] {
    const frames: Buffer[] = []
    for (const b of chunk) {
      if (this.#escape) {
        if (b === ESC_END) this.#buf.push(END)
        else if (b === ESC_ESC) this.#buf.push(ESC)
        else this.#buf.push(b)
        this.#escape = false
      } else if (b === END) {
        if (this.#inFrame && this.#buf.length > 0) {
          frames.push(Buffer.from(this.#buf))
        }
        this.#buf = []
        this.#inFrame = true
      } else if (b === ESC) {
        this.#escape = true
      } else {
        if (this.#inFrame) this.#buf.push(b)
      }
    }
    return frames
  }

  clear(): void {
    this.#buf = []
    this.#inFrame = false
    this.#escape = false
  }
}
