import { expect } from 'chai'
import { MockTransport } from './MockTransport.ts'

describe('MockTransport', () => {
  it('starts closed', () => {
    const t = new MockTransport()
    expect(t.isOpen).to.be.false
  })

  it('open() flips isOpen to true', async () => {
    const t = new MockTransport()
    await t.open()
    expect(t.isOpen).to.be.true
  })

  it('close() flips isOpen to false and emits close', async () => {
    const t = new MockTransport()
    await t.open()
    let closed = false
    t.on('close', () => { closed = true })
    await t.close()
    expect(t.isOpen).to.be.false
    expect(closed).to.be.true
  })

  it('write() rejects when closed', async () => {
    const t = new MockTransport()
    let threw: unknown
    try { await t.write('x') } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
  })

  it('write() records bytes to the writeLog as Buffer', async () => {
    const t = new MockTransport()
    await t.open()
    await t.write('hi')
    await t.write(new Uint8Array([1, 2]))
    expect(t.writeLog).to.have.length(2)
    expect(t.writeLog[0]).to.deep.equal(Buffer.from('hi'))
    expect(t.writeLog[1]).to.deep.equal(Buffer.from([1, 2]))
  })

  it('inject() emits data event and feeds the device side', async () => {
    const t = new MockTransport()
    await t.open()
    const chunks: Buffer[] = []
    t.on('data', c => chunks.push(c))
    t.inject(Buffer.from([0xAA, 0xBB]))
    expect(chunks).to.have.length(1)
    expect(chunks[0]).to.deep.equal(Buffer.from([0xAA, 0xBB]))
  })

  it('inject() throws when transport is closed', () => {
    const t = new MockTransport()
    expect(() => t.inject(Buffer.from([1]))).to.throw()
  })

  it('clearWriteLog() empties the writeLog', async () => {
    const t = new MockTransport()
    await t.open()
    await t.write('x')
    t.clearWriteLog()
    expect(t.writeLog).to.deep.equal([])
  })

  it('records setSignals calls in signalsLog', async () => {
    const t = new MockTransport()
    await t.setSignals({ dtr: true, rts: false })
    await t.setSignals({ rts: true })
    expect(t.signalsLog).to.deep.equal([
      { dtr: true, rts: false },
      { rts: true },
    ])
  })

  it('signalsLog starts empty', () => {
    const t = new MockTransport()
    expect(t.signalsLog).to.deep.equal([])
  })
})
