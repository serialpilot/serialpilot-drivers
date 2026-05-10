import { expect } from 'chai'
import { slipEncode, SlipDecoder } from './slip.ts'

describe('slip', () => {
  describe('slipEncode', () => {
    it('wraps a simple payload with END markers', () => {
      const out = slipEncode(Buffer.from([0x01, 0x02, 0x03]))
      expect([...out]).to.deep.equal([0xC0, 0x01, 0x02, 0x03, 0xC0])
    })

    it('escapes 0xC0 as ESC + ESC_END', () => {
      const out = slipEncode(Buffer.from([0xC0]))
      expect([...out]).to.deep.equal([0xC0, 0xDB, 0xDC, 0xC0])
    })

    it('escapes 0xDB as ESC + ESC_ESC', () => {
      const out = slipEncode(Buffer.from([0xDB]))
      expect([...out]).to.deep.equal([0xC0, 0xDB, 0xDD, 0xC0])
    })

    it('handles empty data (zero-length frame)', () => {
      const out = slipEncode(Buffer.from([]))
      expect([...out]).to.deep.equal([0xC0, 0xC0])
    })
  })

  describe('SlipDecoder', () => {
    it('emits a single complete frame', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0x01, 0x02, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x01, 0x02])
    })

    it('handles ESC + ESC_END → 0xC0', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xDB, 0xDC, 0x99, 0xC0]))
      expect([...frames[0]]).to.deep.equal([0xC0, 0x99])
    })

    it('handles ESC + ESC_ESC → 0xDB', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xDB, 0xDD, 0xC0]))
      expect([...frames[0]]).to.deep.equal([0xDB])
    })

    it('joins frames split across pushes', () => {
      const d = new SlipDecoder()
      expect(d.push(Buffer.from([0xC0, 0x01]))).to.deep.equal([])
      expect(d.push(Buffer.from([0x02, 0xC0]))).to.have.length(1)
    })

    it('drops empty frames (back-to-back END)', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xC0, 0xC0, 0x01, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x01])
    })

    it('multiple frames in one chunk', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0x01, 0xC0, 0xC0, 0x02, 0xC0]))
      expect(frames).to.have.length(2)
      expect([...frames[0]]).to.deep.equal([0x01])
      expect([...frames[1]]).to.deep.equal([0x02])
    })

    it('clear() drops in-progress frame', () => {
      const d = new SlipDecoder()
      d.push(Buffer.from([0xC0, 0x01, 0x02]))
      d.clear()
      const frames = d.push(Buffer.from([0xC0, 0x99, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x99])
    })
  })
})
