import { expect } from 'chai'
import {
  encodeReadHolding,
  encodeReadInput,
  encodeWriteSingle,
  encodeWriteMultiple,
  parseResponse,
  decodeReadResponse,
} from './frames.ts'
import { appendCrc } from './crc.ts'
import { FunctionCode } from './types.ts'
import type { ModbusError } from './types.ts'

describe('frames', () => {
  describe('encodeReadHolding', () => {
    it('encodes the textbook FC03 request and reports null fixed length', () => {
      const r = encodeReadHolding(1, 0, 10)
      expect([...r.frame.slice(0, 6)]).to.deep.equal([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A])
      expect(r.expectedResponseLength).to.be.null
      // CRC-16 of 01 03 00 00 00 0A = 0xCDC5 → bytes 6,7 = C5 CD
      expect(r.frame[6]).to.equal(0xC5)
      expect(r.frame[7]).to.equal(0xCD)
    })
  })

  describe('encodeReadInput', () => {
    it('encodes FC04', () => {
      const r = encodeReadInput(1, 0, 10)
      expect(r.frame[1]).to.equal(0x04)
      expect(r.expectedResponseLength).to.be.null
    })
  })

  describe('encodeWriteSingle', () => {
    it('encodes FC06 and reports 8-byte fixed response length', () => {
      const r = encodeWriteSingle(1, 0x0001, 0x0003)
      expect([...r.frame.slice(0, 6)]).to.deep.equal([0x01, 0x06, 0x00, 0x01, 0x00, 0x03])
      expect(r.expectedResponseLength).to.equal(8)
    })
  })

  describe('encodeWriteMultiple', () => {
    it('encodes FC10 with byteCount and 8-byte fixed response length', () => {
      const r = encodeWriteMultiple(1, 0x0010, [0xAAAA, 0xBBBB])
      // body: slave fc start(2) qty(2) bc data(4) → 1 + 1 + 2 + 2 + 1 + 4 = 11 + crc(2) = 13
      expect(r.frame).to.have.length(13)
      expect(r.frame[1]).to.equal(0x10)
      expect(r.frame.readUInt16BE(2)).to.equal(0x0010)
      expect(r.frame.readUInt16BE(4)).to.equal(2)
      expect(r.frame[6]).to.equal(4)
      expect(r.frame.readUInt16BE(7)).to.equal(0xAAAA)
      expect(r.frame.readUInt16BE(9)).to.equal(0xBBBB)
      expect(r.expectedResponseLength).to.equal(8)
    })
  })

  describe('parseResponse', () => {
    it('parses a successful FC03 response into data', () => {
      // slave=1, fc=3, byteCount=4, regs=[0x000A, 0x000B], + CRC
      const body = Buffer.from([0x01, 0x03, 0x04, 0x00, 0x0A, 0x00, 0x0B])
      const frame = appendCrc(body)
      const r = parseResponse(frame, 1, FunctionCode.ReadHoldingRegisters)
      expect(r.data).to.deep.equal(Buffer.from([0x04, 0x00, 0x0A, 0x00, 0x0B]))
    })

    it('throws CRC_MISMATCH when the CRC is wrong', () => {
      const body = Buffer.from([0x01, 0x03, 0x04, 0x00, 0x0A, 0x00, 0x0B])
      const frame = appendCrc(body)
      frame[3] ^= 0x01
      let threw: any
      try { parseResponse(frame, 1, FunctionCode.ReadHoldingRegisters) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('CRC_MISMATCH')
    })

    it('throws ADDRESS_MISMATCH when slave addr differs', () => {
      const body = Buffer.from([0x02, 0x03, 0x02, 0x00, 0x0A])
      const frame = appendCrc(body)
      let threw: any
      try { parseResponse(frame, 1, FunctionCode.ReadHoldingRegisters) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('ADDRESS_MISMATCH')
    })

    it('throws EXCEPTION with .exceptionCode for FC|0x80 frames', () => {
      const body = Buffer.from([0x01, 0x83, 0x02])  // 0x03 | 0x80 = 0x83, exception code 2 (illegal data address)
      const frame = appendCrc(body)
      let threw: any
      try { parseResponse(frame, 1, FunctionCode.ReadHoldingRegisters) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('EXCEPTION')
      expect((threw as ModbusError).exceptionCode).to.equal(2)
    })

    it('throws FUNCTION_MISMATCH when FC differs and is not an exception', () => {
      const body = Buffer.from([0x01, 0x04, 0x02, 0x00, 0x0A])  // FC 4 instead of expected 3
      const frame = appendCrc(body)
      let threw: any
      try { parseResponse(frame, 1, FunctionCode.ReadHoldingRegisters) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('FUNCTION_MISMATCH')
    })

    it('throws INVALID_RESPONSE on a too-short frame', () => {
      let threw: any
      try { parseResponse(Buffer.from([0x01, 0x03]), 1, FunctionCode.ReadHoldingRegisters) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('INVALID_RESPONSE')
    })
  })

  describe('decodeReadResponse', () => {
    it('splits bytes into BE 16-bit register values', () => {
      const data = Buffer.from([0x04, 0x00, 0x0A, 0x00, 0x0B])
      expect(decodeReadResponse(data)).to.deep.equal([10, 11])
    })

    it('throws INVALID_RESPONSE when byteCount mismatches', () => {
      const data = Buffer.from([0x06, 0x00, 0x0A, 0x00, 0x0B])  // says 6 bytes but only has 4
      let threw: any
      try { decodeReadResponse(data) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('INVALID_RESPONSE')
    })

    it('throws INVALID_RESPONSE on odd byteCount', () => {
      const data = Buffer.from([0x03, 0x00, 0x0A, 0x00])
      let threw: any
      try { decodeReadResponse(data) } catch (e) { threw = e }
      expect((threw as ModbusError).code).to.equal('INVALID_RESPONSE')
    })
  })
})
