import { expect } from 'chai'
import { parseRMC } from './parseRMC.ts'

describe('parseRMC', () => {
  it('parses an active RMC sentence', () => {
    const fields = ['083559.00', 'A', '4717.11437', 'N', '00833.91522', 'E', '0.004', '77.52', '091202', '', '', 'A']
    const r = parseRMC(fields)
    expect(r).to.not.be.null
    expect(r!.active).to.be.true
    expect(r!.lat).to.be.closeTo(47 + 17.11437 / 60, 1e-9)
    expect(r!.lon).to.be.closeTo(8 + 33.91522 / 60, 1e-9)
    expect(r!.speedKnots).to.be.closeTo(0.004, 1e-9)
    expect(r!.heading).to.be.closeTo(77.52, 1e-9)
    expect(r!.date).to.be.instanceOf(Date)
    expect(r!.date!.getUTCFullYear()).to.equal(2002)
    expect(r!.date!.getUTCMonth()).to.equal(11)
    expect(r!.date!.getUTCDate()).to.equal(9)
    expect(r!.time).to.be.instanceOf(Date)
    expect(r!.time!.getUTCHours()).to.equal(8)
    expect(r!.time!.getUTCMinutes()).to.equal(35)
  })

  it('marks status V as inactive', () => {
    const fields = ['083559.00', 'V', '', '', '', '', '', '', '091202', '', '', 'N']
    const r = parseRMC(fields)
    expect(r!.active).to.be.false
  })

  it('returns null on too few fields', () => {
    expect(parseRMC(['083559'])).to.be.null
  })

  it('parses dates with the standard 80-pivot', () => {
    const fA = ['000000', 'A', '0', 'N', '0', 'E', '0', '0', '010100', '', '', 'A']
    const fB = ['000000', 'A', '0', 'N', '0', 'E', '0', '0', '010180', '', '', 'A']
    const fC = ['000000', 'A', '0', 'N', '0', 'E', '0', '0', '010179', '', '', 'A']
    expect(parseRMC(fA)!.date!.getUTCFullYear()).to.equal(2000)
    expect(parseRMC(fB)!.date!.getUTCFullYear()).to.equal(1980)
    expect(parseRMC(fC)!.date!.getUTCFullYear()).to.equal(2079)
  })
})
