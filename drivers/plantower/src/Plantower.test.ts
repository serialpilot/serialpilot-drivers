import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Plantower } from './Plantower.ts'
import type { Reading, CompactReading, RawReading, ParseError } from './types.ts'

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

const PM5003_WORDS = [10, 20, 30, 10, 20, 30, 100, 50, 20, 10, 5, 2, 1]
const PM5003_FRAME = makeFullFrame(PM5003_WORDS)

function makeCompactFrame(words: number[]): Buffer {
  const frameLength = 20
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

const PMS3003_WORDS = [10, 20, 30, 10, 20, 30, 5]
const PMS3003_FRAME = makeCompactFrame(PMS3003_WORDS)

describe('Plantower', () => {
  it('emits a reading event for a PMS5003 frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
    expect(readings[0].pm2_5).to.equal(20)
    expect(readings[0].particles0_3).to.equal(100)
  })

  it('emits a reading-compact event for a PMS3003 frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const compacts: CompactReading[] = []
    p.on('reading-compact', r => compacts.push(r))
    t.inject(PMS3003_FRAME)
    expect(compacts).to.have.length(1)
    expect(compacts[0].pm2_5).to.equal(20)
  })

  it('emits reading-raw alongside every valid frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const raws: RawReading[] = []
    p.on('reading-raw', r => raws.push(r))
    t.inject(PM5003_FRAME)
    expect(raws).to.have.length(1)
    expect(raws[0].model).to.equal('PMS5003')
    expect(raws[0].checksumOk).to.be.true
  })

  it('emits parse-error for an invalid frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const errors: ParseError[] = []
    p.on('parse-error', e => errors.push(e))
    const frameLength = 4
    const buf = Buffer.alloc(4 + frameLength)
    buf[0] = 0x42
    buf[1] = 0x4D
    buf.writeUInt16BE(frameLength, 2)
    buf.writeUInt16BE(0, 4)
    let sum = 0
    for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
    buf.writeUInt16BE(sum & 0xFFFF, buf.length - 2)
    t.inject(buf)
    expect(errors).to.have.length(1)
    expect(errors[0].reason).to.match(/frame length/i)
  })

  it('does not emit events when stop()ped', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    await p.stop()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(0)
  })

  it('handles fragmented chunks across multiple inject() calls', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME.slice(0, 10))
    t.inject(PM5003_FRAME.slice(10, 20))
    t.inject(PM5003_FRAME.slice(20))
    expect(readings).to.have.length(1)
    expect(readings[0].pm2_5).to.equal(20)
  })

  it('clears buffer on stop()', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    t.inject(PM5003_FRAME.slice(0, 10))
    await p.stop()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
  })

  it('handles multiple frames in a single chunk', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(Buffer.concat([PM5003_FRAME, PM5003_FRAME]))
    expect(readings).to.have.length(2)
  })

  it('emits both reading and reading-raw for PMS5003', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    const raws: RawReading[] = []
    p.on('reading', r => readings.push(r))
    p.on('reading-raw', r => raws.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
    expect(raws).to.have.length(1)
  })

  it('does not emit before start() is called', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(0)
  })
})
