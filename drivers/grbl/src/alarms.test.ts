import { expect } from 'chai'
import { alarmMessage } from './alarms.ts'

describe('alarmMessage', () => {
  it('returns the canonical message for known alarms', () => {
    expect(alarmMessage(1)).to.match(/hard limit/i)
    expect(alarmMessage(2)).to.match(/soft limit/i)
    expect(alarmMessage(3)).to.match(/reset.*motion/i)
    expect(alarmMessage(9)).to.match(/no limit switches|homing fail/i)
  })
  it('falls back to a generic message for unknown alarms', () => {
    expect(alarmMessage(99)).to.match(/unknown.*99/i)
  })
})
