import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Grbl } from './Grbl.ts'
import type { Status, AlarmInfo, FeedbackInfo } from './types.ts'

const STATUS_IDLE = '<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n'
const STATUS_RUN = '<Run|MPos:1.0,2.0,3.0|FS:500,12000>\r\n'

describe('Grbl', () => {
  it('emits status events for <...> frames', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const statuses: Status[] = []
    g.on('status', s => statuses.push(s))
    t.inject(Buffer.from(STATUS_IDLE))
    expect(statuses).to.have.length(1)
    expect(statuses[0].state).to.equal('Idle')
  })

  it('emits alarm events for ALARM:N lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const alarms: AlarmInfo[] = []
    g.on('alarm', a => alarms.push(a))
    t.inject(Buffer.from('ALARM:1\r\n'))
    expect(alarms).to.have.length(1)
    expect(alarms[0].code).to.equal(1)
    expect(alarms[0].message).to.match(/hard limit/i)
  })

  it('emits feedback events for [MSG:...] lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const fb: FeedbackInfo[] = []
    g.on('feedback', f => fb.push(f))
    t.inject(Buffer.from('[MSG:Reset to continue]\r\n'))
    expect(fb).to.have.length(1)
    expect(fb[0].message).to.equal('Reset to continue')
  })

  it('home() writes $H and resolves on ok', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.home()
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['$H\n'])
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('jog() writes a $J= line and resolves on ok', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.jog({ x: 10, feed: 500 })
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.map(b => b.toString())[0]).to.match(/^\$J=G91 .*X10.*F500\n$/)
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('streamGcode() sends each line and waits for ok between them', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    async function* lines() { yield 'G1 X1 F100'; yield 'G1 X2'; yield 'G1 X3' }
    const p = g.streamGcode(lines())
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(1)
    t.inject(Buffer.from('ok\r\n'))
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(2)
    t.inject(Buffer.from('ok\r\n'))
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(3)
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('feedHold/cycleStart/softReset write single bytes', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    g.feedHold()
    g.cycleStart()
    await g.softReset()
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['!', '~', '\x18'])
  })

  it('softReset cancels pending commands', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.home()
    await new Promise(r => setTimeout(r, 5))
    await g.softReset()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/reset/i)
  })

  it('getStatus() requests `?` and resolves with the next status frame', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const promise = g.getStatus()
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['?'])
    t.inject(Buffer.from(STATUS_RUN))
    const status = await promise
    expect(status.state).to.equal('Run')
    expect(status.feed).to.equal(500)
  })

  it('pollStatus(intervalMs) sends `?` periodically and 0 stops polling', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    g.pollStatus(20)
    await new Promise(r => setTimeout(r, 70))
    const writesDuringPolling = t.writeLog.length
    g.pollStatus(0)
    t.clearWriteLog()
    await new Promise(r => setTimeout(r, 50))
    expect(writesDuringPolling).to.be.at.least(2)
    expect(t.writeLog).to.have.length(0)
  })

  it('emits parse-error for unrecognized lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const errors: any[] = []
    g.on('parse-error', e => errors.push(e))
    t.inject(Buffer.from('something weird\r\n'))
    expect(errors).to.have.length(1)
  })

  it('emits a command-error event for GRBL error:N lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const cmdErrors: any[] = []
    g.on('command-error', e => cmdErrors.push(e))
    const p = g.home()
    await new Promise(r => setTimeout(r, 5))
    t.inject(Buffer.from('error:9\r\n'))
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(cmdErrors).to.have.length(1)
    expect(cmdErrors[0].code).to.equal(9)
    expect(cmdErrors[0].message).to.match(/lock/i)
  })

  it('jog() rejects when no axes are provided', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    let rejected: any
    try { await g.jog({ feed: 500 }) } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/at least one of x, y, or z/i)
  })

  it('close() rejects pending getStatus() promises and clears the poll timer', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    g.pollStatus(20)
    const p = g.getStatus()
    await g.close()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/closed/i)
    // Poll timer was cleared — no further `?` writes after close.
    t.clearWriteLog()
    await new Promise(r => setTimeout(r, 60))
    expect(t.writeLog).to.have.length(0)
  })
})
