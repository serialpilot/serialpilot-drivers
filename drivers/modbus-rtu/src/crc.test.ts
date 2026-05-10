import { expect } from 'chai'
import { crc16Modbus, appendCrc, verifyCrc } from './crc.ts'

describe('crc', () => {
  describe('crc16Modbus', () => {
    it('returns 0xFFFF on empty input (initial state)', () => {
      expect(crc16Modbus(Buffer.from([]))).to.equal(0xFFFF)
    })

    it('matches a known FC03 request CRC: 01 03 00 00 00 0A → 0xCDC5', () => {
      // Textbook example from Modbus reference: read 10 holding regs from slave 1 starting at 0
      expect(crc16Modbus(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))).to.equal(0xCDC5)
    })

    it('produces a 16-bit value for arbitrary input', () => {
      const v = crc16Modbus(Buffer.from([0x01, 0x06, 0x00, 0x01, 0x00, 0x03]))
      expect(v).to.be.a('number')
      expect(v).to.be.at.least(0)
      expect(v).to.be.at.most(0xFFFF)
    })

    it('produces different CRCs for different inputs', () => {
      const a = crc16Modbus(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
      const b = crc16Modbus(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0B]))
      expect(a).to.not.equal(b)
    })
  })

  describe('appendCrc', () => {
    it('appends the CRC in LSB-first order (Modbus convention)', () => {
      const out = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
      expect(out).to.have.length(8)
      // 0xCDC5 in LSB-first = C5 CD
      expect(out[6]).to.equal(0xC5)
      expect(out[7]).to.equal(0xCD)
    })
  })

  describe('verifyCrc', () => {
    it('accepts a frame with valid CRC', () => {
      const frame = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
      expect(verifyCrc(frame)).to.be.true
    })

    it('rejects a frame with corrupted body', () => {
      const frame = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
      frame[3] ^= 0x01
      expect(verifyCrc(frame)).to.be.false
    })

    it('rejects a frame too short to contain a CRC', () => {
      expect(verifyCrc(Buffer.from([0x01]))).to.be.false
      expect(verifyCrc(Buffer.from([0x01, 0x02]))).to.be.false
    })
  })
})
