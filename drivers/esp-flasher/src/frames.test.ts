import { expect } from 'chai'
import { encodeRequest, parseResponse, dataChecksum } from './frames.ts'
import { Opcode } from './types.ts'

describe('frames', () => {
  describe('encodeRequest', () => {
    it('encodes a SYNC request with empty data and zero checksum', () => {
      const out = encodeRequest(Opcode.SYNC, Buffer.alloc(0))
      expect(out.length).to.equal(8)
      expect(out[0]).to.equal(0x00)
      expect(out[1]).to.equal(0x08)
      expect(out.readUInt16LE(2)).to.equal(0)
      expect(out.readUInt32LE(4)).to.equal(0)
    })

    it('includes data after the header', () => {
      const data = Buffer.from([0xAA, 0xBB, 0xCC])
      const out = encodeRequest(Opcode.READ_REG, data)
      expect(out.length).to.equal(8 + 3)
      expect(out.readUInt16LE(2)).to.equal(3)
      expect([...out.slice(8)]).to.deep.equal([0xAA, 0xBB, 0xCC])
    })

    it('places provided checksum into the header', () => {
      const data = Buffer.from([0xDE, 0xAD, 0xBE, 0xEF])
      const out = encodeRequest(Opcode.FLASH_DATA, data, 0x12345678)
      expect(out.readUInt32LE(4)).to.equal(0x12345678)
    })
  })

  describe('dataChecksum', () => {
    it('starts from seed 0xEF and XORs each byte', () => {
      expect(dataChecksum(Buffer.from([0x01]))).to.equal(0xEE)
    })
    it('handles empty data', () => {
      expect(dataChecksum(Buffer.from([]))).to.equal(0xEF)
    })
    it('XORs over multiple bytes', () => {
      expect(dataChecksum(Buffer.from([0x01, 0x02, 0x04]))).to.equal(0xE8)
    })
  })

  describe('parseResponse', () => {
    it('parses a successful SYNC response', () => {
      const buf = Buffer.from([0x01, 0x08, 0x02, 0x00, 0, 0, 0, 0, 0x00, 0x00])
      const r = parseResponse(buf)
      expect(r).to.not.be.null
      expect(r!.opcode).to.equal(0x08)
      expect(r!.length).to.equal(2)
      expect(r!.value).to.equal(0)
      expect(r!.status).to.equal(0)
    })

    it('parses a READ_REG response with the value field populated', () => {
      const buf = Buffer.from([0x01, 0x0A, 0x02, 0x00, 0x78, 0x56, 0x34, 0x12, 0x00, 0x00])
      const r = parseResponse(buf)
      expect(r!.opcode).to.equal(0x0A)
      expect(r!.value).to.equal(0x12345678)
      expect(r!.status).to.equal(0)
    })

    it('reports non-zero status from the data tail', () => {
      const buf = Buffer.from([0x01, 0x08, 0x02, 0x00, 0, 0, 0, 0, 0x01, 0x05])
      const r = parseResponse(buf)
      expect(r!.status).to.equal(0x05)
    })

    it('returns null on too-short frames', () => {
      expect(parseResponse(Buffer.from([0x01, 0x08]))).to.be.null
    })

    it('returns null when direction byte is not 0x01', () => {
      const buf = Buffer.from([0x00, 0x08, 0x02, 0x00, 0, 0, 0, 0, 0, 0])
      expect(parseResponse(buf)).to.be.null
    })

    it('returns null when len does not match the data tail size', () => {
      const buf = Buffer.from([0x01, 0x08, 0x04, 0x00, 0, 0, 0, 0, 0x00, 0x00])
      expect(parseResponse(buf)).to.be.null
    })
  })
})
