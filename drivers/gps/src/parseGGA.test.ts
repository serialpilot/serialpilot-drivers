import { expect } from 'chai'
import { parseGGA } from './parseGGA.ts'

describe('parseGGA', () => {
  it('parses the textbook example', () => {
    const fields = ['GPGGA', '123519', '4807.038', 'N', '01131.000', 'E', '1', '08', '0.9', '545.4', 'M', '46.9', 'M', '', ''].slice(1)
    const r = parseGGA(fields)
    expect(r).to.not.be.null
    expect(r!.fixQuality).to.equal(1)
    expect(r!.sats).to.equal(8)
    expect(r!.hdop).to.be.closeTo(0.9, 1e-9)
    expect(r!.altMeters).to.be.closeTo(545.4, 1e-9)
    expect(r!.geoidSepMeters).to.be.closeTo(46.9, 1e-9)
    expect(r!.lat).to.be.closeTo(48 + 7.038 / 60, 1e-9)
    expect(r!.lon).to.be.closeTo(11 + 31.000 / 60, 1e-9)
    expect(r!.time).to.be.instanceOf(Date)
    expect(r!.time!.getUTCHours()).to.equal(12)
    expect(r!.time!.getUTCMinutes()).to.equal(35)
    expect(r!.time!.getUTCSeconds()).to.equal(19)
  })

  it('handles negative latitude (S) and longitude (W)', () => {
    const fields = ['123519', '4807.038', 'S', '01131.000', 'W', '1', '08', '0.9', '545.4', 'M', '46.9', 'M', '', '']
    const r = parseGGA(fields)
    expect(r!.lat).to.be.closeTo(-(48 + 7.038 / 60), 1e-9)
    expect(r!.lon).to.be.closeTo(-(11 + 31.000 / 60), 1e-9)
  })

  it('returns null fields for empty positional data (no fix)', () => {
    const fields = ['000000', '', '', '', '', '0', '0', '', '', 'M', '', 'M', '', '']
    const r = parseGGA(fields)
    expect(r!.fixQuality).to.equal(0)
    expect(r!.lat).to.be.null
    expect(r!.lon).to.be.null
    expect(r!.altMeters).to.be.null
    expect(r!.hdop).to.be.null
  })

  it('returns null when there are too few fields', () => {
    expect(parseGGA(['123519', '4807.038'])).to.be.null
  })

  it('returns null when fixQuality is not numeric', () => {
    const fields = ['123519', '4807.038', 'N', '01131.000', 'E', 'x', '08', '0.9', '545.4', 'M', '46.9', 'M', '', '']
    expect(parseGGA(fields)).to.be.null
  })
})
