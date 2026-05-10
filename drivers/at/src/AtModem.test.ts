import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { AtModem } from './AtModem.ts'
import type { AtError, AtResponse } from './types.ts'

function injectLines(t: MockTransport, ...lines: string[]): void {
  t.inject(Buffer.from(lines.map(l => `${l}\r\n`).join('')))
}

describe('AtModem', () => {
  it('sendCommand resolves on OK with collected info lines', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.sendCommand('AT+CSQ')
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['AT+CSQ\r\n'])
    injectLines(t, '+CSQ: 22,99', 'OK')
    const r: AtResponse = await p
    expect(r.lines).to.deep.equal(['+CSQ: 22,99'])
    expect(r.finalResult).to.equal('OK')
  })

  it('sendCommand rejects on ERROR with typed AtError', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.sendCommand('AT+BAD')
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'ERROR')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('ERROR')
  })

  it('emits urc when a line arrives while no command is in flight', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const urcs: { line: string }[] = []
    m.on('urc', u => urcs.push(u))
    injectLines(t, '+CMTI: "SM",3')
    expect(urcs).to.deep.equal([{ line: '+CMTI: "SM",3' }])
  })

  it('does not emit urc for lines arriving during a command', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const urcs: { line: string }[] = []
    m.on('urc', u => urcs.push(u))
    const p = m.sendCommand('AT+CSQ')
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, '+CSQ: 22,99', 'OK')
    await p
    expect(urcs).to.deep.equal([])
  })

  it('getIdentity returns the joined info lines from ATI', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getIdentity()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'Quectel', 'EC25', 'Revision: EC25EFAR06A03M4G', 'OK')
    expect(await p).to.equal('Quectel\nEC25\nRevision: EC25EFAR06A03M4G')
  })

  it('getImei returns the IMEI', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getImei()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, '351234567890123', 'OK')
    expect(await p).to.equal('351234567890123')
  })

  it('getIccid returns the ICCID', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getIccid()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, '8991101200003204510F', 'OK')
    expect(await p).to.equal('8991101200003204510F')
  })

  it('getImei rejects with PARSE_FAILED when no IMEI is present', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getImei()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'OK')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('PARSE_FAILED')
  })

  it('getSignalStrength returns rssi/ber', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getSignalStrength()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, '+CSQ: 22,99', 'OK')
    expect(await p).to.deep.equal({ rssi: 22, ber: 99 })
  })

  it('getNetworkRegistration parses +CREG', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getNetworkRegistration()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, '+CREG: 0,1', 'OK')
    expect(await p).to.deep.include({ status: 'registered-home' })
  })

  it('close() rejects pending commands with code CLOSED', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.sendCommand('AT+SLOW', { timeoutMs: 5000 })
    await new Promise(r => setTimeout(r, 5))
    await m.close()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('CLOSED')
  })

  it('echo:true strips the echoed command line', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t, echo: true })
    await m.open()
    const p = m.sendCommand('ATI')
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'ATI', 'Quectel', 'EC25', 'OK')
    const r = await p
    expect(r.lines).to.deep.equal(['Quectel', 'EC25'])
  })

  it('getIccid rejects with PARSE_FAILED when no ICCID is present', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getIccid()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'OK')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('PARSE_FAILED')
  })

  it('getSignalStrength rejects with PARSE_FAILED when no +CSQ is present', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getSignalStrength()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'OK')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('PARSE_FAILED')
  })

  it('getNetworkRegistration rejects with PARSE_FAILED when no +CREG is present', async () => {
    const t = new MockTransport()
    const m = new AtModem({ transport: t })
    await m.open()
    const p = m.getNetworkRegistration()
    await new Promise(r => setTimeout(r, 5))
    injectLines(t, 'OK')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('PARSE_FAILED')
  })
})
