import { expect } from 'chai'
import { parseFrame } from './parseFrame.ts'
import type { ParseResult } from './types.ts'

function makeBuf(frameLength: number, words: number[]): Buffer {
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

describe('parseFrame', () => {
  it('parses a PMS5003/1003 full frame (13 words)', () => {
    const words = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
    const buf = makeBuf(28, words)
    const r = parseFrame(buf) as ParseResult & { ok: true, kind: 'full' }
    expect(r.ok).to.be.true
    expect(r.kind).to.equal('full')
    expect(r.data.pm1_0Cf1).to.equal(1)
    expect(r.data.pm2_5Cf1).to.equal(2)
    expect(r.data.pm10Cf1).to.equal(3)
    expect(r.data.pm1_0).to.equal(4)
    expect(r.data.pm2_5).to.equal(5)
    expect(r.data.pm10).to.equal(6)
    expect(r.data.particles0_3).to.equal(7)
    expect(r.data.particles0_5).to.equal(8)
    expect(r.data.particles1_0).to.equal(9)
    expect(r.data.particles2_5).to.equal(10)
    expect(r.data.particles5_0).to.equal(11)
    expect(r.data.particles10).to.equal(12)
    expect(r.raw.model).to.equal('PMS5003')
    expect(r.raw.checksumOk).to.be.true
  })

  it('parses a PMS3003 compact frame (7 words)', () => {
    const words = [10, 20, 30, 10, 20, 30, 40]
    const buf = makeBuf(20, words)
    const r = parseFrame(buf) as ParseResult & { ok: true, kind: 'compact' }
    expect(r.ok).to.be.true
    expect(r.kind).to.equal('compact')
    expect(r.data.pm1_0Cf1).to.equal(10)
    expect(r.data.pm2_5Cf1).to.equal(20)
    expect(r.data.pm10Cf1).to.equal(30)
    expect(r.data.pm1_0).to.equal(10)
    expect(r.data.pm2_5).to.equal(20)
    expect(r.data.pm10).to.equal(30)
    expect(r.raw.model).to.equal('PMS3003')
    expect(r.raw.checksumOk).to.be.true
  })

  it('rejects a buffer with bad start bytes', () => {
    const buf = Buffer.alloc(32)
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/start/i)
  })

  it('rejects a buffer with wrong length (too short)', () => {
    const buf = Buffer.alloc(10)
    buf[0] = 0x42
    buf[1] = 0x4D
    buf.writeUInt16BE(28, 2)
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/short/i)
  })

  it('rejects a buffer with bad checksum', () => {
    const words = Array(13).fill(0)
    const buf = makeBuf(28, words)
    buf[10] = buf[10] ^ 0xFF
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/checksum/i)
  })

  it('rejects an unexpected frame length', () => {
    const words = Array(5).fill(0)
    const buf = makeBuf(12, words)
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/frame length/i)
  })

  it('includes all raw words in RawReading', () => {
    const words = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300]
    const buf = makeBuf(28, words)
    const r = parseFrame(buf) as ParseResult & { ok: true }
    if (!r.ok) throw new Error('expected ok')
    expect(r.raw.words).to.deep.equal(words)
    expect(r.raw.frameLength).to.equal(28)
  })
})
