import { expect } from 'chai'
import { computeChecksum, verifySentence } from './checksum.ts'

describe('checksum', () => {
  describe('computeChecksum', () => {
    it('returns 0 for empty body', () => {
      expect(computeChecksum('')).to.equal(0)
    })
    it('XORs ASCII bytes', () => {
      expect(computeChecksum('AB')).to.equal(0x03)
    })
    it('matches the textbook GPGGA example', () => {
      const body = 'GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,'
      expect(computeChecksum(body)).to.equal(0x47)
    })
  })

  describe('verifySentence', () => {
    it('accepts a sentence with a valid checksum', () => {
      const ok = verifySentence('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')
      expect(ok).to.equal('GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,')
    })
    it('rejects a sentence with a bad checksum', () => {
      const ok = verifySentence('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*FF')
      expect(ok).to.be.null
    })
    it('rejects a sentence missing the leading $', () => {
      expect(verifySentence('GPGGA,...*47')).to.be.null
    })
    it('rejects a sentence missing the *', () => {
      expect(verifySentence('$GPGGA,123519')).to.be.null
    })
    it('rejects a sentence with malformed checksum hex', () => {
      expect(verifySentence('$GPGGA,123519*ZZ')).to.be.null
    })
    it('accepts lowercase hex in the checksum', () => {
      const body = 'GNRMC,000000.00,A,0000.0,N,00000.0,E,0,0,010100,,,A'
      const cs = computeChecksum(body).toString(16).padStart(2, '0').toLowerCase()
      expect(verifySentence(`$${body}*${cs}`)).to.equal(body)
    })
  })
})
