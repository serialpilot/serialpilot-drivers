import { expect } from 'chai'
import { BinaryCommandQueue } from './BinaryCommandQueue.ts'
import type { Response } from './types.ts'

const okResp = (opcode: number, value = 0, dataTail: number[] = [0, 0]): Response => ({
  opcode, length: dataTail.length, value, data: Buffer.from(dataTail), status: dataTail[dataTail.length - 1],
})

describe('BinaryCommandQueue', () => {
  it('writes and resolves with a matching response', async () => {
    const writes: Buffer[] = []
    const q = new BinaryCommandQueue({ write: async b => { writes.push(b) } })
    const p = q.enqueue(0x08, Buffer.from([1, 2]))
    await Promise.resolve()
    expect(writes).to.have.length(1)
    q.handleResponse(okResp(0x08))
    const r = await p
    expect(r.opcode).to.equal(0x08)
  })

  it('rejects when status is non-zero', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0))
    await Promise.resolve()
    q.handleResponse(okResp(0x08, 0, [0x01, 0x05]))
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.status).to.equal(0x05)
  })

  it('ignores responses with the wrong opcode', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0))
    await Promise.resolve()
    q.handleResponse(okResp(0x99))
    q.handleResponse(okResp(0x08))
    await p
  })

  it('serializes — second request waits for first', async () => {
    const writes: Buffer[] = []
    const q = new BinaryCommandQueue({ write: async b => { writes.push(b) } })
    const p1 = q.enqueue(0x08, Buffer.from([1]))
    const p2 = q.enqueue(0x0A, Buffer.from([2]))
    await Promise.resolve()
    expect(writes).to.have.length(1)
    q.handleResponse(okResp(0x08))
    await p1
    await Promise.resolve()
    expect(writes).to.have.length(2)
    q.handleResponse(okResp(0x0A))
    await p2
  })

  it('rejects on timeout', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0), { timeoutMs: 50 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected.message).to.match(/timeout/i)
  })

  it('cancelAll() rejects pending', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p1 = q.enqueue(0x08, Buffer.alloc(0))
    const p2 = q.enqueue(0x0A, Buffer.alloc(0))
    q.cancelAll('reset')
    let r1: any, r2: any
    try { await p1 } catch (e) { r1 = e }
    try { await p2 } catch (e) { r2 = e }
    expect(r1.message).to.match(/reset/i)
    expect(r2).to.be.instanceOf(Error)
  })

  it('rejects the in-flight item when the writer rejects', async () => {
    const q = new BinaryCommandQueue({
      write: async () => { throw new Error('port closed mid-write') },
    })
    const p = q.enqueue(0x08, Buffer.alloc(0))
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/port closed mid-write/i)
  })

  it('queued items hit their own timeout while waiting behind an in-flight command', async () => {
    let releaseFirst: () => void
    const firstWriteDone = new Promise<void>(r => { releaseFirst = r })
    const q = new BinaryCommandQueue({
      write: async () => { await firstWriteDone /* hold first writer until released */ },
    })
    const p1 = q.enqueue(0x08, Buffer.alloc(0)) // hangs in-flight
    const p2 = q.enqueue(0x0A, Buffer.alloc(0), { timeoutMs: 30 }) // queued
    let r2: any
    try { await p2 } catch (e) { r2 = e }
    expect(r2).to.be.instanceOf(Error)
    expect(r2.message).to.match(/timeout.*queued/i)
    // Release the first writer; first call still resolves cleanly via handleResponse
    releaseFirst!()
    q.handleResponse({ opcode: 0x08, length: 2, value: 0, data: Buffer.from([0, 0]), status: 0 })
    await p1
  })
})
