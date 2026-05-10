import { expect } from 'chai'
import { parseStatus } from './parseStatus.ts'

describe('parseStatus', () => {
  it('parses a textbook idle frame', () => {
    const s = parseStatus('<Idle|MPos:0.000,0.000,0.000|FS:0,0>')
    expect(s).to.not.be.null
    expect(s!.state).to.equal('Idle')
    expect(s!.mPos).to.deep.equal({ x: 0, y: 0, z: 0 })
    expect(s!.feed).to.equal(0)
    expect(s!.spindle).to.equal(0)
  })

  it('parses a complex run frame with overrides and pins', () => {
    const s = parseStatus('<Run|MPos:1.234,5.678,-2.5|FS:500,12000|Bf:15,128|Pn:XP|Ov:100,100,100|WCO:1.0,2.0,3.0>')
    expect(s!.state).to.equal('Run')
    expect(s!.mPos).to.deep.equal({ x: 1.234, y: 5.678, z: -2.5 })
    expect(s!.feed).to.equal(500)
    expect(s!.spindle).to.equal(12000)
    expect(s!.plannerAvail).to.equal(15)
    expect(s!.rxAvail).to.equal(128)
    expect(s!.pins).to.equal('XP')
    expect(s!.override).to.deep.equal({ feed: 100, rapid: 100, spindle: 100 })
    expect(s!.wco).to.deep.equal({ x: 1, y: 2, z: 3 })
  })

  it('parses a wPos-only frame', () => {
    const s = parseStatus('<Hold|WPos:5.5,0.0,0.0|FS:0,0>')
    expect(s!.state).to.equal('Hold')
    expect(s!.wPos).to.deep.equal({ x: 5.5, y: 0, z: 0 })
    expect(s!.mPos).to.be.undefined
  })

  it('preserves unknown state strings (forward compat)', () => {
    const s = parseStatus('<FuturisticMode|MPos:0,0,0>')
    expect(s!.state).to.equal('FuturisticMode')
  })

  it('ignores unknown fields silently', () => {
    const s = parseStatus('<Idle|FutureField:abc|MPos:0,0,0>')
    expect(s!.state).to.equal('Idle')
    expect(s!.mPos).to.deep.equal({ x: 0, y: 0, z: 0 })
  })

  it('returns null on missing < or >', () => {
    expect(parseStatus('Idle|MPos:0,0,0')).to.be.null
    expect(parseStatus('<Idle|MPos:0,0,0')).to.be.null
  })

  it('returns null on missing state segment', () => {
    expect(parseStatus('<>')).to.be.null
    expect(parseStatus('<|MPos:0,0,0>')).to.be.null
  })

  it('returns null when MPos has the wrong number of components', () => {
    expect(parseStatus('<Idle|MPos:0,0>')).to.be.null
  })
})
