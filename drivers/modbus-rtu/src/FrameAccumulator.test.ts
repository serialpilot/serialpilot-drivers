import { expect } from 'chai'
import { FrameAccumulator } from './FrameAccumulator.ts'
import { appendCrc } from './crc.ts'
import { FunctionCode } from './types.ts'

describe('FrameAccumulator', () => {
  it('returns a complete fixed-length frame in one push', () => {
    const acc = new FrameAccumulator()
    acc.expect({ fc: FunctionCode.WriteSingleRegister, fixedLength: 8 })
    const frame = appendCrc(Buffer.from([0x01, 0x06, 0x00, 0x01, 0x00, 0x03]))
    expect(acc.push(frame)).to.deep.equal(frame)
  })

  it('returns null while incomplete and resolves on the final chunk', () => {
    const acc = new FrameAccumulator()
    acc.expect({ fc: FunctionCode.WriteSingleRegister, fixedLength: 8 })
    const full = appendCrc(Buffer.from([0x01, 0x06, 0x00, 0x01, 0x00, 0x03]))
    expect(acc.push(full.slice(0, 3))).to.be.null
    expect(acc.push(full.slice(3, 6))).to.be.null
    const out = acc.push(full.slice(6))
    expect(out).to.deep.equal(full)
  })

  it('returns a 5-byte exception frame regardless of declared fixedLength', () => {
    const acc = new FrameAccumulator()
    acc.expect({ fc: FunctionCode.ReadHoldingRegisters, fixedLength: null })
    // 0x83 = 0x03 | 0x80
    const frame = appendCrc(Buffer.from([0x01, 0x83, 0x02]))
    expect(frame).to.have.length(5)
    expect(acc.push(frame)).to.deep.equal(frame)
  })

  it('uses the byteCount byte for read-response total length', () => {
    const acc = new FrameAccumulator()
    acc.expect({ fc: FunctionCode.ReadHoldingRegisters, fixedLength: null })
    // slave=1 fc=3 byteCount=4 + 4 data + 2 CRC = 9 total
    const frame = appendCrc(Buffer.from([0x01, 0x03, 0x04, 0x00, 0x0A, 0x00, 0x0B]))
    expect(frame).to.have.length(9)
    expect(acc.push(frame)).to.deep.equal(frame)
  })

  it('throws when push() is called without a prior expect()', () => {
    const acc = new FrameAccumulator()
    expect(() => acc.push(Buffer.from([0x01]))).to.throw(/expect/i)
  })

  it('clear() drops partial state so the next expect()+push() starts fresh', () => {
    const acc = new FrameAccumulator()
    acc.expect({ fc: FunctionCode.WriteSingleRegister, fixedLength: 8 })
    acc.push(Buffer.from([0x01, 0x06, 0x00]))
    acc.clear()
    acc.expect({ fc: FunctionCode.WriteSingleRegister, fixedLength: 8 })
    const frame = appendCrc(Buffer.from([0x02, 0x06, 0x00, 0x01, 0x00, 0x03]))
    expect(acc.push(frame)).to.deep.equal(frame)
  })
})
