import { expect } from 'chai'
import { CommandQueue } from './CommandQueue.ts'

describe('CommandQueue', () => {
  it('writes a single command and resolves on ok', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async line => { writes.push(line) } })
    const p = q.enqueue('G0 X10\n')
    // Allow microtask for write() to be invoked
    await Promise.resolve()
    expect(writes).to.deep.equal(['G0 X10\n'])
    q.handleOk()
    await p
  })

  it('rejects with code on error:N', async () => {
    const q = new CommandQueue({ write: async () => {} })
    const p = q.enqueue('badcmd\n')
    await Promise.resolve()
    q.handleError(9, 'locked')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.code).to.equal(9)
    expect(rejected.message).to.match(/locked/i)
  })

  it('serializes — second command does not write until first completes', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async line => { writes.push(line) } })
    const p1 = q.enqueue('first\n')
    const p2 = q.enqueue('second\n')
    await Promise.resolve()
    expect(writes).to.deep.equal(['first\n'])
    q.handleOk()
    await p1
    await Promise.resolve()
    expect(writes).to.deep.equal(['first\n', 'second\n'])
    q.handleOk()
    await p2
  })

  it('respects maxInFlight > 1 (issues both writes immediately)', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async line => { writes.push(line) }, maxInFlight: 2 })
    const p1 = q.enqueue('a\n')
    const p2 = q.enqueue('b\n')
    await Promise.resolve()
    expect(writes).to.deep.equal(['a\n', 'b\n'])
    q.handleOk(); await p1
    q.handleOk(); await p2
  })

  it('rejects on timeout', async () => {
    const q = new CommandQueue({ write: async () => {} })
    const p = q.enqueue('slow\n', { timeoutMs: 20 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/timeout/i)
  })

  it('cancelAll() rejects every pending command', async () => {
    const q = new CommandQueue({ write: async () => {} })
    const p1 = q.enqueue('a\n')
    const p2 = q.enqueue('b\n')
    q.cancelAll('soft reset')
    let r1: any, r2: any
    try { await p1 } catch (e) { r1 = e }
    try { await p2 } catch (e) { r2 = e }
    expect(r1).to.be.instanceOf(Error)
    expect(r1.message).to.match(/soft reset/i)
    expect(r2).to.be.instanceOf(Error)
  })

  it('rejects the in-flight item when the writer rejects', async () => {
    const q = new CommandQueue({
      write: async () => { throw new Error('port closed mid-write') },
    })
    const p = q.enqueue('boom\n')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/port closed mid-write/i)
  })
})
