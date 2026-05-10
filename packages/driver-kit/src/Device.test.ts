import { expect } from 'chai'
import { EventEmitter } from 'node:events'
import { Device } from './Device.ts'
import type { Transport } from './Transport.ts'

class FakeTransport extends EventEmitter implements Transport {
  isOpen = false
  openCalls = 0
  closeCalls = 0
  written: (Uint8Array | string)[] = []
  async open() { this.openCalls += 1; this.isOpen = true }
  async close() { this.closeCalls += 1; this.isOpen = false; this.emit('close') }
  async write(d: Uint8Array | string) { this.written.push(d) }
}

class TestDevice extends Device {}

describe('Device', () => {
  it('starts in state "closed"', () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    expect(d.state).to.equal('closed')
  })

  it('transitions closed → opening → open on open()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    const states: string[] = []
    d.on('state', s => states.push(s))
    await d.open()
    expect(states).to.deep.equal(['opening', 'open'])
    expect(d.state).to.equal('open')
    expect(t.openCalls).to.equal(1)
  })

  it('transitions open → closing → closed on close()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const states: string[] = []
    d.on('state', s => states.push(s))
    await d.close()
    expect(states).to.deep.equal(['closing', 'closed'])
    expect(d.state).to.equal('closed')
    expect(t.closeCalls).to.equal(1)
  })

  it('emits "open" event after open()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    let opened = false
    d.on('open', () => { opened = true })
    await d.open()
    expect(opened).to.be.true
  })

  it('forwards transport "data" events as device "data" events', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const chunks: Buffer[] = []
    d.on('data', c => chunks.push(c))
    t.emit('data', Buffer.from([1, 2, 3]))
    expect(chunks).to.have.length(1)
    expect(chunks[0]).to.deep.equal(Buffer.from([1, 2, 3]))
  })

  it('forwards transport "error" events as device "error" events', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const errors: Error[] = []
    d.on('error', e => errors.push(e))
    const boom = new Error('boom')
    t.emit('error', boom)
    expect(errors).to.deep.equal([boom])
  })

  it('throws if open() is called twice', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    let threw: unknown
    try { await d.open() } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
    expect((threw as Error).message).to.match(/already open/i)
  })

  it('is a no-op to call close() when already closed', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.close()
    expect(d.state).to.equal('closed')
    expect(t.closeCalls).to.equal(0)
  })

  it('unwires transport listeners and enters error state when open() fails', async () => {
    class FailingTransport extends EventEmitter implements Transport {
      isOpen = false
      async open() { throw new Error('port busy') }
      async close() { this.isOpen = false }
      async write() { /* no-op */ }
    }
    const t = new FailingTransport()
    const d = new TestDevice(t)
    let threw: unknown
    try { await d.open() } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
    expect((threw as Error).message).to.equal('port busy')
    expect(d.state).to.equal('error')

    const events: string[] = []
    d.on('data', () => events.push('data'))
    d.on('error', () => events.push('error'))
    d.on('close', () => events.push('close'))
    t.on('error', () => { /* suppress unhandled error throw at transport */ })
    t.emit('data', Buffer.from([1]))
    t.emit('error', new Error('post-fail'))
    t.emit('close')
    expect(events).to.deep.equal([])
  })

  it('allows open() to retry from error state after a previous open() failed', async () => {
    let shouldFail = true
    class FlakyTransport extends EventEmitter implements Transport {
      isOpen = false
      openCalls = 0

      async open() {
        this.openCalls += 1
        if (shouldFail) throw new Error('first attempt fails')
        this.isOpen = true
      }

      async close() { this.isOpen = false }

      async write() { /* no-op */ }
    }
    const t = new FlakyTransport()
    const d = new TestDevice(t)
    let firstErr: unknown
    try { await d.open() } catch (e) { firstErr = e }
    expect(firstErr).to.be.instanceOf(Error)
    expect(d.state).to.equal('error')

    shouldFail = false
    await d.open()
    expect(d.state).to.equal('open')
    expect(t.openCalls).to.equal(2)
  })
})
