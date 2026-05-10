import { expect } from 'chai'
import { AtCommandQueue } from './AtCommandQueue.ts'
import type { AtError } from './types.ts'

describe('AtCommandQueue', () => {
  it('writes command + CRLF and resolves with collected info lines on OK', async () => {
    const writes: string[] = []
    const q = new AtCommandQueue({ write: async (s) => { writes.push(s) } })
    const p = q.enqueue('AT+CSQ')
    await Promise.resolve()
    expect(writes).to.deep.equal(['AT+CSQ\r\n'])
    q.handleLine('+CSQ: 22,99')
    q.handleLine('OK')
    const r = await p
    expect(r.lines).to.deep.equal(['+CSQ: 22,99'])
    expect(r.finalResult).to.equal('OK')
  })

  it('rejects on ERROR with code "ERROR"', async () => {
    const q = new AtCommandQueue({ write: async () => {} })
    const p = q.enqueue('AT+BAD')
    await Promise.resolve()
    q.handleLine('ERROR')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect((rejected as AtError).code).to.equal('ERROR')
  })

  it('rejects on +CME ERROR: N with code "CME:N"', async () => {
    const q = new AtCommandQueue({ write: async () => {} })
    const p = q.enqueue('AT+CSCS=?')
    await Promise.resolve()
    q.handleLine('+CME ERROR: 13')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('CME:13')
  })

  it('rejects on +CMS ERROR: N with code "CMS:N"', async () => {
    const q = new AtCommandQueue({ write: async () => {} })
    const p = q.enqueue('AT+CMGS=?')
    await Promise.resolve()
    q.handleLine('+CMS ERROR: 22')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('CMS:22')
  })

  it('strips echoed command line when echo:true', async () => {
    const q = new AtCommandQueue({ write: async () => {}, echo: true })
    const p = q.enqueue('ATI')
    await Promise.resolve()
    q.handleLine('ATI')           // echo — stripped
    q.handleLine('Quectel')
    q.handleLine('EC25')
    q.handleLine('OK')
    const r = await p
    expect(r.lines).to.deep.equal(['Quectel', 'EC25'])
  })

  it('rejects on timeout with code "TIMEOUT"', async () => {
    const q = new AtCommandQueue({ write: async () => {} })
    const p = q.enqueue('AT+SLOW', { timeoutMs: 30 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('TIMEOUT')
  })

  it('cancelAll() rejects in-flight + pending with the given reason', async () => {
    const q = new AtCommandQueue({ write: async () => {} })
    const p1 = q.enqueue('AT+A')
    const p2 = q.enqueue('AT+B')
    await Promise.resolve()
    q.cancelAll('CLOSED')
    let r1: any, r2: any
    try { await p1 } catch (e) { r1 = e }
    try { await p2 } catch (e) { r2 = e }
    expect((r1 as AtError).code).to.equal('CLOSED')
    expect((r2 as AtError).code).to.equal('CLOSED')
  })

  it('rejects in-flight when writer rejects', async () => {
    const q = new AtCommandQueue({ write: async () => { throw new Error('port closed') } })
    const p = q.enqueue('AT+X')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as AtError).code).to.equal('WRITE_FAILED')
  })

  it('serializes commands — second waits for first to complete', async () => {
    const writes: string[] = []
    const q = new AtCommandQueue({ write: async (s) => { writes.push(s) } })
    const p1 = q.enqueue('AT+A')
    const p2 = q.enqueue('AT+B')
    await Promise.resolve()
    expect(writes).to.deep.equal(['AT+A\r\n'])
    q.handleLine('OK')
    await p1
    await Promise.resolve()
    expect(writes).to.deep.equal(['AT+A\r\n', 'AT+B\r\n'])
    q.handleLine('OK')
    await p2
  })
})
