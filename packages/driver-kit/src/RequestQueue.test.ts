import { expect } from 'chai'
import { RequestQueue } from './RequestQueue.ts'

describe('RequestQueue', () => {
  it('writes immediately when idle and resolves on resolveCurrent', async () => {
    const writes: string[] = []
    const q = new RequestQueue<string>()
    const p = q.enqueue(async () => { writes.push('w1') })
    await Promise.resolve()
    expect(writes).to.deep.equal(['w1'])
    q.resolveCurrent('done')
    expect(await p).to.equal('done')
  })

  it('rejects on rejectCurrent with the supplied Error', async () => {
    const q = new RequestQueue<void>()
    const p = q.enqueue(async () => {})
    await Promise.resolve()
    q.rejectCurrent(new Error('boom'))
    let r: any
    try { await p } catch (e) { r = e }
    expect(r).to.be.instanceOf(Error)
    expect((r as Error).message).to.equal('boom')
  })

  it('serializes — second enqueue waits for first resolveCurrent', async () => {
    const writes: string[] = []
    const q = new RequestQueue<void>()
    const p1 = q.enqueue(async () => { writes.push('a') })
    const p2 = q.enqueue(async () => { writes.push('b') })
    await Promise.resolve()
    expect(writes).to.deep.equal(['a'])
    q.resolveCurrent()
    await p1
    await Promise.resolve()
    expect(writes).to.deep.equal(['a', 'b'])
    q.resolveCurrent()
    await p2
  })

  it('respects maxInFlight > 1 — issues both writes immediately', async () => {
    const writes: string[] = []
    const q = new RequestQueue<void>({ maxInFlight: 2 })
    const p1 = q.enqueue(async () => { writes.push('a') })
    const p2 = q.enqueue(async () => { writes.push('b') })
    await Promise.resolve()
    expect(writes).to.deep.equal(['a', 'b'])
    expect(q.inFlight).to.equal(2)
    q.resolveCurrent()
    await p1
    q.resolveCurrent()
    await p2
  })

  it('resolveCurrent / rejectCurrent operate on the oldest in-flight item (FIFO)', async () => {
    const q = new RequestQueue<string>({ maxInFlight: 2 })
    const p1 = q.enqueue(async () => {})
    const p2 = q.enqueue(async () => {})
    await Promise.resolve()
    q.resolveCurrent('first')
    expect(await p1).to.equal('first')
    q.resolveCurrent('second')
    expect(await p2).to.equal('second')
  })

  it('rejects on timeout', async () => {
    const q = new RequestQueue<void>()
    const p = q.enqueue(async () => {}, { timeoutMs: 30 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect((rejected as Error).message).to.match(/timeout/i)
  })

  it('cancelAll(reason) rejects in-flight + pending with Error(reason)', async () => {
    const q = new RequestQueue<void>()
    const p1 = q.enqueue(async () => {})
    const p2 = q.enqueue(async () => {})
    await Promise.resolve()
    q.cancelAll('reset')
    let r1: any, r2: any
    try { await p1 } catch (e) { r1 = e }
    try { await p2 } catch (e) { r2 = e }
    expect(r1.message).to.match(/reset/i)
    expect(r2).to.be.instanceOf(Error)
  })

  it('cancelAll(Error) rejects with that Error directly', async () => {
    const q = new RequestQueue<void>()
    const p = q.enqueue(async () => {})
    await Promise.resolve()
    const sentinel = new Error('sentinel')
    q.cancelAll(sentinel)
    let r: any
    try { await p } catch (e) { r = e }
    expect(r).to.equal(sentinel)
  })

  it('rejects in-flight when the writer rejects', async () => {
    const q = new RequestQueue<void>()
    const p = q.enqueue(async () => { throw new Error('write fail') })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect((rejected as Error).message).to.match(/write fail/i)
  })

  it('resolveCurrent / rejectCurrent are no-ops when nothing is in flight', () => {
    const q = new RequestQueue<void>()
    expect(() => q.resolveCurrent()).to.not.throw()
    expect(() => q.rejectCurrent(new Error('nope'))).to.not.throw()
  })

  it('exposes inFlight count', async () => {
    const q = new RequestQueue<void>({ maxInFlight: 3 })
    expect(q.inFlight).to.equal(0)
    q.enqueue(async () => {})
    q.enqueue(async () => {})
    await Promise.resolve()
    expect(q.inFlight).to.equal(2)
    q.cancelAll('done')
    expect(q.inFlight).to.equal(0)
  })
})
