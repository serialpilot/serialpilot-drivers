export class LineBuffer {
  #pending = ''

  push(chunk: Buffer): string[] {
    this.#pending += chunk.toString('utf8')
    const out: string[] = []
    let idx: number
    while ((idx = this.#pending.indexOf('\n')) >= 0) {
      let line = this.#pending.slice(0, idx)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      this.#pending = this.#pending.slice(idx + 1)
      if (line.length > 0) out.push(line)
    }
    return out
  }

  clear(): void {
    this.#pending = ''
  }
}
