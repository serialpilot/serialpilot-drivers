import { expect } from 'chai'
import { FixAggregator } from './FixAggregator.ts'
import type { Gga, Rmc } from './types.ts'

const sampleGga: Gga = {
  time: new Date('2026-01-01T12:00:00Z'),
  lat: 47.5,
  lon: 8.5,
  fixQuality: 1,
  sats: 8,
  hdop: 0.9,
  altMeters: 545.4,
  geoidSepMeters: 46.9,
}
const sampleRmc: Rmc = {
  time: new Date('2026-01-01T12:00:00Z'),
  active: true,
  lat: 47.5,
  lon: 8.5,
  speedKnots: 5.2,
  heading: 90,
  date: new Date('2026-01-01T00:00:00Z'),
}

describe('FixAggregator', () => {
  it('emits a fix when GGA then RMC arrive within the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    expect(agg.pushGga(sampleGga)).to.be.null
    now = 1500
    const fix = agg.pushRmc(sampleRmc)
    expect(fix).to.not.be.null
    expect(fix!.lat).to.equal(47.5)
    expect(fix!.lon).to.equal(8.5)
    expect(fix!.altMeters).to.equal(545.4)
    expect(fix!.speedKnots).to.equal(5.2)
    expect(fix!.heading).to.equal(90)
    expect(fix!.sats).to.equal(8)
    expect(fix!.hdop).to.equal(0.9)
    expect(fix!.time).to.deep.equal(sampleGga.time)
  })

  it('emits a fix when RMC then GGA arrive within the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    expect(agg.pushRmc(sampleRmc)).to.be.null
    now = 1200
    const fix = agg.pushGga(sampleGga)
    expect(fix).to.not.be.null
  })

  it('drops a stale GGA when RMC arrives after the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 3000
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })

  it('does not emit a fix when GGA reports no positional data', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga({ ...sampleGga, lat: null, lon: null, fixQuality: 0 })
    now = 1500
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })

  it('does not emit a fix when RMC is inactive', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 1500
    expect(agg.pushRmc({ ...sampleRmc, active: false })).to.be.null
  })

  it('clears pair state after emitting a fix', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 1500
    expect(agg.pushRmc(sampleRmc)).to.not.be.null
    now = 2000
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })
})
