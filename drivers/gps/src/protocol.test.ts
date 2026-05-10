import { expect } from 'chai'
import { parse } from './protocol.ts'

describe('protocol.parse', () => {
  it('parses a valid GGA', () => {
    const r = parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')
    expect(r.ok).to.be.true
    if (r.ok) {
      expect(r.value.kind).to.equal('GGA')
      expect(r.value.data.fixQuality).to.equal(1)
    }
  })

  it('parses a valid RMC', () => {
    const r = parse('$GNRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A*49')
    expect(r.ok).to.be.true
    if (r.ok) expect(r.value.kind).to.equal('RMC')
  })

  it('accepts $GN, $GL, $GA talker IDs in addition to $GP', () => {
    const r = parse('$GNGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*59')
    expect(r.ok).to.be.true
  })

  it('returns parse error on bad checksum', () => {
    const r = parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*FF')
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/checksum/i)
  })

  it('returns parse error on unknown sentence type', () => {
    const body = 'GPXYZ,1,2,3'
    let cs = 0; for (const c of body) cs ^= c.charCodeAt(0)
    const sentence = `$${body}*${cs.toString(16).toUpperCase().padStart(2, '0')}`
    const r = parse(sentence)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/unknown/i)
  })

  it('returns parse error when the per-sentence parser rejects fields', () => {
    const body = 'GPGGA,123519'
    let cs = 0; for (const c of body) cs ^= c.charCodeAt(0)
    const sentence = `$${body}*${cs.toString(16).toUpperCase().padStart(2, '0')}`
    const r = parse(sentence)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/malformed|fields/i)
  })

  it('returns parse error on invalid envelope (no $)', () => {
    const r = parse('GPGGA,...')
    expect(r.ok).to.be.false
  })
})
