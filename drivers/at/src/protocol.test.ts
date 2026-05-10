import { expect } from 'chai'
import {
  parseFinalResult,
  parseCsq,
  parseCreg,
  parseCgsn,
  parseCcid,
} from './protocol.ts'

describe('protocol', () => {
  describe('parseFinalResult', () => {
    it('recognizes OK', () => {
      expect(parseFinalResult('OK')).to.deep.equal({ kind: 'ok' })
    })
    it('recognizes ERROR', () => {
      expect(parseFinalResult('ERROR')).to.deep.equal({ kind: 'error' })
    })
    it('recognizes +CME ERROR: N', () => {
      expect(parseFinalResult('+CME ERROR: 13')).to.deep.equal({ kind: 'cme', code: 13 })
    })
    it('recognizes +CMS ERROR: N', () => {
      expect(parseFinalResult('+CMS ERROR: 22')).to.deep.equal({ kind: 'cms', code: 22 })
    })
    it('returns null for non-final lines', () => {
      expect(parseFinalResult('+CSQ: 22,99')).to.be.null
      expect(parseFinalResult('Quectel')).to.be.null
      expect(parseFinalResult('')).to.be.null
    })
    it('returns null when CME/CMS code is non-numeric', () => {
      expect(parseFinalResult('+CME ERROR: abc')).to.be.null
    })
  })

  describe('parseCsq', () => {
    it('parses a normal CSQ', () => {
      expect(parseCsq('+CSQ: 22,99')).to.deep.equal({ rssi: 22, ber: 99 })
    })
    it('handles missing space after colon', () => {
      expect(parseCsq('+CSQ:22,99')).to.deep.equal({ rssi: 22, ber: 99 })
    })
    it('returns null for malformed CSQ', () => {
      expect(parseCsq('+CSQ: bad')).to.be.null
      expect(parseCsq('+CSQ: 22')).to.be.null
      expect(parseCsq('not a csq line')).to.be.null
    })
  })

  describe('parseCreg', () => {
    it('parses a 2-field response (registered home)', () => {
      expect(parseCreg('+CREG: 0,1')).to.deep.include({ status: 'registered-home' })
    })
    it('parses a 4-field response with LAC and cell ID', () => {
      const r = parseCreg('+CREG: 0,5,"FFFE","00112233"')
      expect(r).to.deep.equal({
        status: 'registered-roaming',
        lac: 'FFFE',
        cellId: '00112233',
      })
    })
    it('maps each status code', () => {
      expect(parseCreg('+CREG: 0,0')!.status).to.equal('unregistered')
      expect(parseCreg('+CREG: 0,2')!.status).to.equal('searching')
      expect(parseCreg('+CREG: 0,3')!.status).to.equal('denied')
      expect(parseCreg('+CREG: 0,4')!.status).to.equal('unknown')
    })
    it('returns null on malformed input', () => {
      expect(parseCreg('+CREG:')).to.be.null
      expect(parseCreg('weird')).to.be.null
    })
  })

  describe('parseCgsn', () => {
    it('extracts a bare-numeric IMEI', () => {
      // Quectel/SIMCom often answer +CGSN with just the IMEI on its own line.
      expect(parseCgsn(['351234567890123'])).to.equal('351234567890123')
    })
    it('extracts an IMEI from a +CGSN: prefix line', () => {
      expect(parseCgsn(['+CGSN: "351234567890123"'])).to.equal('351234567890123')
    })
    it('extracts an IMEI from an unquoted +CGSN: prefix line', () => {
      expect(parseCgsn(['+CGSN: 351234567890123'])).to.equal('351234567890123')
    })
    it('returns null when no numeric line is present', () => {
      expect(parseCgsn(['random text', 'more text'])).to.be.null
      expect(parseCgsn([])).to.be.null
    })
  })

  describe('parseCcid', () => {
    it('extracts a bare-numeric ICCID', () => {
      expect(parseCcid(['8991101200003204510F'])).to.equal('8991101200003204510F')
    })
    it('extracts an ICCID from a +CCID: prefix line', () => {
      expect(parseCcid(['+CCID: "8991101200003204510F"'])).to.equal('8991101200003204510F')
    })
    it('returns null on missing ICCID', () => {
      expect(parseCcid([])).to.be.null
      expect(parseCcid(['only OK'])).to.be.null
    })
  })
})
