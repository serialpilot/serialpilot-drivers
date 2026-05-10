import { expect } from 'chai'
import { FrameParser } from './FrameParser.ts'

function makeFullFrame(words: number[]): Buffer {
  const frameLength = words.length * 2 + 2
  const buf = Buffer.alloc(4 + frameLength)
  buf[0] = 0x42
  buf[1] = 0x4D
  buf.writeUInt16BE(frameLength, 2)
  for (let i = 0; i < words.length; i++) {
    buf.writeUInt16BE(words[i], 4 + i * 2)
  }
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  buf.writeUInt16BE(sum & 0xFFFF, buf.length - 2)
  return buf
}

function makeCompactFrame(words: number[]): Buffer {
  return makeFullFrame(words)
}

describe('FrameParser', () => {
  it('yields a complete frame when all bytes arrive at once', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    words[0] = 1
    const frame = makeFullFrame(words)
    const result = p.push(frame)
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('yields nothing when only partial bytes arrive', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const result = p.push(frame.slice(0, 5))
    expect(result).to.have.length(0)
  })

  it('yields a complete frame when bytes arrive one at a time', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    let found: Buffer[] = []
    for (let i = 0; i < frame.length; i++) {
      const result = p.push(frame.slice(i, i + 1))
      found = found.concat(result)
    }
    expect(found).to.have.length(1)
    expect(found[0]).to.deep.equal(frame)
  })

  it('yields two frames when they arrive in one chunk', () => {
    const p = new FrameParser()
    const words1 = Array(13).fill(0)
    const words2 = Array(7).fill(1)
    const frame1 = makeFullFrame(words1)
    const frame2 = makeCompactFrame(words2)
    const result = p.push(Buffer.concat([frame1, frame2]))
    expect(result).to.have.length(2)
    expect(result[0]).to.deep.equal(frame1)
    expect(result[1]).to.deep.equal(frame2)
  })

  it('skips garbage bytes before a valid frame', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const garbage = Buffer.from([0xFF, 0xFE, 0x00])
    const result = p.push(Buffer.concat([garbage, frame]))
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('skips garbage bytes containing a false start (0x42 not followed by 0x4D)', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const falseStart = Buffer.from([0x42, 0x00])
    const result = p.push(Buffer.concat([falseStart, frame]))
    expect(result.length).to.be.greaterThan(0)
    const realFrame = result.find(f => f[0] === 0x42 && f[1] === 0x4D && f.length === 32)
    expect(realFrame).to.not.be.undefined
  })

  it('clear() resets internal buffer', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    p.push(frame.slice(0, 10))
    p.clear()
    const result = p.push(frame)
    expect(result).to.have.length(1)
  })

  it('yields a PMS3003 compact frame (7 words)', () => {
    const p = new FrameParser()
    const words = Array(7).fill(5)
    const frame = makeCompactFrame(words)
    const result = p.push(frame)
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('does not yield a frame with bad checksum', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const corrupt = Buffer.from(frame)
    corrupt[10] = corrupt[10] ^ 0xFF
    const result = p.push(corrupt)
    expect(result).to.have.length(0)
  })
})
