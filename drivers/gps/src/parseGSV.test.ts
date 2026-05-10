import { expect } from 'chai'
import { parseGSV } from './parseGSV.ts'

describe('parseGSV', () => {
  it('parses a typical GSV with 4 satellites', () => {
    const fields = ['3', '1', '11', '03', '03', '111', '00', '04', '15', '270', '00', '06', '01', '010', '00', '13', '06', '292', '00']
    const r = parseGSV(fields)
    expect(r).to.not.be.null
    expect(r!.totalMessages).to.equal(3)
    expect(r!.messageNumber).to.equal(1)
    expect(r!.satsInView).to.equal(11)
    expect(r!.satellites).to.have.length(4)
    expect(r!.satellites[0]).to.deep.include({ prn: 3, elevation: 3, azimuth: 111, snr: 0 })
  })

  it('handles a partial last message with fewer satellites', () => {
    const fields = ['3', '3', '11', '22', '42', '067', '42']
    const r = parseGSV(fields)
    expect(r!.satellites).to.have.length(1)
    expect(r!.satellites[0]).to.deep.include({ prn: 22, elevation: 42, azimuth: 67, snr: 42 })
  })

  it('emits null SNR when the field is empty (sat tracked but no signal)', () => {
    const fields = ['1', '1', '1', '03', '03', '111', '']
    const r = parseGSV(fields)
    expect(r!.satellites[0].snr).to.be.null
  })

  it('returns null on too few header fields', () => {
    expect(parseGSV(['3', '1'])).to.be.null
  })
})
