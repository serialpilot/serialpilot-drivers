import { expect } from 'chai'
import { classify } from './protocol.ts'

describe('classify', () => {
  it('recognizes ok', () => {
    expect(classify('ok').kind).to.equal('ok')
  })
  it('recognizes error:N', () => {
    const r = classify('error:9')
    expect(r.kind).to.equal('error')
    if (r.kind === 'error') {
      expect(r.code).to.equal(9)
      expect(r.message).to.match(/lock/i)
    }
  })
  it('recognizes ALARM:N', () => {
    const r = classify('ALARM:1')
    expect(r.kind).to.equal('alarm')
    if (r.kind === 'alarm') {
      expect(r.code).to.equal(1)
      expect(r.message).to.match(/hard limit/i)
    }
  })
  it('recognizes status frames', () => {
    const r = classify('<Idle|MPos:0,0,0|FS:0,0>')
    expect(r.kind).to.equal('status')
    if (r.kind === 'status') {
      expect(r.data.state).to.equal('Idle')
    }
  })
  it('recognizes [MSG:...] feedback', () => {
    const r = classify('[MSG:Reset to continue]')
    expect(r.kind).to.equal('feedback')
    if (r.kind === 'feedback') {
      expect(r.message).to.equal('Reset to continue')
    }
  })
  it('returns unknown for unrecognized lines', () => {
    const r = classify('Grbl 1.1f [\'$\' for help]')
    expect(r.kind).to.equal('unknown')
  })
  it('returns unknown for malformed status frames', () => {
    const r = classify('<Idle|MPos:0,0>')
    expect(r.kind).to.equal('unknown')
  })
  it('returns unknown when error code is non-numeric', () => {
    expect(classify('error:abc').kind).to.equal('unknown')
  })
})
