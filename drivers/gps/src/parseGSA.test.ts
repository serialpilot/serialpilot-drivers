import { expect } from 'chai'
import { parseGSA } from './parseGSA.ts'

describe('parseGSA', () => {
  it('parses a 3D fix with several PRNs', () => {
    const fields = ['A', '3', '04', '05', '', '09', '12', '', '', '24', '', '', '', '', '2.5', '1.3', '2.1']
    const r = parseGSA(fields)
    expect(r).to.not.be.null
    expect(r!.mode).to.equal('A')
    expect(r!.fixType).to.equal(3)
    expect(r!.prns).to.deep.equal([4, 5, 9, 12, 24])
    expect(r!.pdop).to.be.closeTo(2.5, 1e-9)
    expect(r!.hdop).to.be.closeTo(1.3, 1e-9)
    expect(r!.vdop).to.be.closeTo(2.1, 1e-9)
  })

  it('handles fix type 1 (no fix) with empty PRN slots', () => {
    const fields = ['A', '1', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']
    const r = parseGSA(fields)
    expect(r!.fixType).to.equal(1)
    expect(r!.prns).to.deep.equal([])
    expect(r!.pdop).to.be.null
  })

  it('returns null on too few fields', () => {
    expect(parseGSA(['A', '3'])).to.be.null
  })

  it('returns null on invalid fixType', () => {
    const fields = ['A', '9', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']
    expect(parseGSA(fields)).to.be.null
  })
})
