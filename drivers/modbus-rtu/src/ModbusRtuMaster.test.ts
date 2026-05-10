import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { ModbusRtuMaster } from './ModbusRtuMaster.ts'
import { appendCrc } from './crc.ts'
import type { ModbusError } from './types.ts'

function buildReadResponse(slave: number, fc: number, regs: number[]): Buffer {
  const byteCount = regs.length * 2
  const body = Buffer.alloc(3 + byteCount)
  body[0] = slave
  body[1] = fc
  body[2] = byteCount
  for (let i = 0; i < regs.length; i++) body.writeUInt16BE(regs[i], 3 + i * 2)
  return appendCrc(body)
}

function buildWriteSingleResponse(slave: number, addr: number, value: number): Buffer {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = 0x06
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(value, 4)
  return appendCrc(body)
}

function buildWriteMultiResponse(slave: number, addr: number, qty: number): Buffer {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = 0x10
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(qty, 4)
  return appendCrc(body)
}

function buildExceptionResponse(slave: number, fc: number, code: number): Buffer {
  return appendCrc(Buffer.from([slave, fc | 0x80, code]))
}

describe('ModbusRtuMaster', () => {
  it('readHoldingRegisters happy path', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 3)
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildReadResponse(1, 0x03, [10, 20, 30]))
    expect(await p).to.deep.equal([10, 20, 30])
  })

  it('readInputRegisters happy path (FC 0x04)', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readInputRegisters(2, 100, 2)
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildReadResponse(2, 0x04, [42, 99]))
    expect(await p).to.deep.equal([42, 99])
  })

  it('writeSingleRegister happy path', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.writeSingleRegister(1, 0x0001, 0x00FF)
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildWriteSingleResponse(1, 0x0001, 0x00FF))
    await p
  })

  it('writeMultipleRegisters happy path', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.writeMultipleRegisters(1, 0x0010, [1, 2, 3])
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildWriteMultiResponse(1, 0x0010, 3))
    await p
  })

  it('exception response rejects with code EXCEPTION and exceptionCode set', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 5)
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildExceptionResponse(1, 0x03, 0x02)) // illegal data address
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('EXCEPTION')
    expect((rejected as ModbusError).exceptionCode).to.equal(0x02)
  })

  it('bad CRC rejects with CRC_MISMATCH', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 1)
    await new Promise(r => setTimeout(r, 5))
    const frame = buildReadResponse(1, 0x03, [10])
    frame[3] ^= 0x01 // corrupt body
    t.inject(frame)
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('CRC_MISMATCH')
  })

  it('wrong FC rejects with FUNCTION_MISMATCH', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 1)
    await new Promise(r => setTimeout(r, 5))
    // Inject a valid FC04 response when FC03 was expected.
    // Slave will report FC04 in the response — but the accumulator was set
    // up for FC03, so the byteCount-driven length still works (FC03/FC04
    // share the same response shape).
    t.inject(buildReadResponse(1, 0x04, [10]))
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('FUNCTION_MISMATCH')
  })

  it('wrong slave addr rejects with ADDRESS_MISMATCH', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 1)
    await new Promise(r => setTimeout(r, 5))
    t.inject(buildReadResponse(2, 0x03, [10])) // slave=2 instead of 1
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('ADDRESS_MISMATCH')
  })

  it('timeout rejects with TIMEOUT', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 1, { timeoutMs: 30 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('TIMEOUT')
  })

  it('close() rejects pending requests with CLOSED', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 1, { timeoutMs: 5000 })
    await new Promise(r => setTimeout(r, 5))
    await m.close()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('CLOSED')
  })

  it('handles fragmented inbound chunks', async () => {
    const t = new MockTransport()
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const p = m.readHoldingRegisters(1, 0, 3)
    await new Promise(r => setTimeout(r, 5))
    const frame = buildReadResponse(1, 0x03, [10, 20, 30])
    // Split across 3 chunks
    t.inject(frame.slice(0, 2))
    t.inject(frame.slice(2, 7))
    t.inject(frame.slice(7))
    expect(await p).to.deep.equal([10, 20, 30])
  })

  it('write failure rejects with WRITE_FAILED', async () => {
    const t = new MockTransport()
    // Override write to reject after open
    const m = new ModbusRtuMaster({ transport: t })
    await m.open()
    const origWrite = t.write.bind(t)
    let calls = 0
    t.write = async (data: Uint8Array | string) => {
      calls += 1
      if (calls === 1) throw new Error('port disconnected')
      return origWrite(data)
    }
    const p = m.readHoldingRegisters(1, 0, 1)
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect((rejected as ModbusError).code).to.equal('WRITE_FAILED')
  })
})
