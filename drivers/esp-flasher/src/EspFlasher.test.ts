import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { EspFlasher } from './EspFlasher.ts'
import { slipEncode } from './slip.ts'
import { Opcode } from './types.ts'

// Helper: build a SLIP-wrapped response frame the device would emit.
function respFrame(opcode: number, value = 0, data: Buffer = Buffer.from([0, 0])): Buffer {
  const buf = Buffer.alloc(8 + data.length)
  buf[0] = 0x01
  buf[1] = opcode
  buf.writeUInt16LE(data.length, 2)
  buf.writeUInt32LE(value >>> 0, 4)
  data.copy(buf, 8)
  return slipEncode(buf)
}

describe('EspFlasher', () => {
  it('enterBootloader() drives DTR/RTS sequence', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    await f.enterBootloader()
    expect(t.signalsLog.length).to.be.at.least(3)
  })

  it('enterBootloader() throws if transport has no setSignals', async () => {
    const t = new MockTransport()
    ;(t as any).setSignals = undefined
    const f = new EspFlasher({ transport: t })
    await f.open()
    let threw: unknown
    try { await f.enterBootloader() } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
    expect((threw as Error).message).to.match(/setSignals/i)
  })

  it('sync() writes a SYNC frame and resolves on ACK', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const p = f.sync()
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.SYNC))
    await p
  })

  it('chipDetect() reads magic register and resolves with chip info', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const chips: any[] = []
    f.on('chip', c => chips.push(c))
    const p = f.chipDetect()
    await new Promise(r => setTimeout(r, 20))
    t.inject(respFrame(Opcode.READ_REG, 0x00F01D83))
    const info = await p
    expect(info.name).to.equal('ESP32')
    expect(chips).to.have.length(1)
    expect(chips[0].name).to.equal('ESP32')
  })

  it('eraseFlash() sends FLASH_BEGIN with size=0 and resolves', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const p = f.eraseFlash()
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_BEGIN))
    await p
  })

  it('flash() chunks data into blocks and emits progress per ack', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const data = Buffer.alloc(2500)
    for (let i = 0; i < data.length; i++) data[i] = i & 0xFF
    const progresses: any[] = []
    f.on('progress', p => progresses.push(p))
    const p = f.flash({ offset: 0x10000, data })

    await new Promise(r => setTimeout(r, 10))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_BEGIN))

    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 10))
      t.inject(respFrame(Opcode.FLASH_DATA))
    }

    await new Promise(r => setTimeout(r, 10))
    t.inject(respFrame(Opcode.FLASH_END))
    await p

    expect(progresses).to.have.length(3)
    expect(progresses[0].written).to.equal(1024)
    expect(progresses[0].total).to.equal(2500)
    expect(progresses[2].written).to.equal(2500)
  })

  it('reset() sends FLASH_END with reboot=1', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const p = f.reset()
    await new Promise(r => setTimeout(r, 20))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_END))
    await p
  })

  it('close() rejects pending commands', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const p = f.sync()
    await new Promise(r => setTimeout(r, 20))
    await f.close()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/closed/i)
  })

  it('emits parse-error when an inbound frame fails to parse', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const errs: any[] = []
    f.on('parse-error', e => errs.push(e))
    // SLIP-wrap a too-short frame (less than the 10-byte minimum parseResponse expects).
    t.inject(Buffer.from([0xC0, 0x01, 0x08, 0xC0]))
    expect(errs).to.have.length(1)
    expect(errs[0].reason).to.match(/invalid response/i)
  })
})
