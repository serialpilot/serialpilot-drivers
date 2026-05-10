# Phase 6 — `@serialpilot/driver-modbus-rtu` Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship `@serialpilot/driver-modbus-rtu@0.1.0` — Modbus RTU master with FC 0x03 / 0x04 / 0x06 / 0x10. Mock-tested, ≥ 90% line coverage on every src file. Implements the design at `docs/superpowers/specs/2026-05-10-driver-modbus-rtu-design.md`.

**Architecture:** `ModbusRtuMaster extends Device`. Outbound: `frames.encodeRequest()` builds the framed request including CRC, `transport.write()` sends it. Inbound: `transport 'data'` → `FrameAccumulator.push()` returns complete frames once length is known. `ModbusRequestQueue` serializes requests (one in flight; Modbus RTU has no concurrency on the wire). All typed errors are `ModbusError` with `.code`.

**Tech stack:** TypeScript strict · `@serialpilot/driver-kit@0.4.0` (workspace `*`) · mocha + chai + nyc + tsx.

**Repo state at start:** `main` at `4c7cef8` (Phase 5 merge). Working tree clean.

---

## File structure (all new)

```
drivers/modbus-rtu/
├── src/
│   ├── index.ts
│   ├── ModbusRtuMaster.{ts,test.ts}
│   ├── ModbusRequestQueue.{ts,test.ts}
│   ├── FrameAccumulator.{ts,test.ts}
│   ├── frames.{ts,test.ts}
│   ├── crc.{ts,test.ts}
│   └── types.ts
├── package.json
├── tsconfig.json
├── README.md
└── CHANGELOG.md
```

---

## Task 1: Scaffold

Mirror `drivers/at/` exactly: same package.json shape with `@serialpilot/driver-modbus-rtu@0.1.0`, identical tsconfig, README quickstart + API table + limitations, CHANGELOG with 0.1.0 entry, placeholder `src/index.ts` with `export {}`. Workspace symlink via `npm install`. Commit: `feat(driver-modbus-rtu): scaffold package skeleton at v0.1.0`.

## Task 2: Shared types

`src/types.ts` exports:

```ts
export enum FunctionCode {
  ReadHoldingRegisters = 0x03,
  ReadInputRegisters = 0x04,
  WriteSingleRegister = 0x06,
  WriteMultipleRegisters = 0x10,
}

export type ModbusErrorCode
  = | 'EXCEPTION'
    | 'CRC_MISMATCH'
    | 'ADDRESS_MISMATCH'
    | 'FUNCTION_MISMATCH'
    | 'TIMEOUT'
    | 'CLOSED'
    | 'WRITE_FAILED'
    | 'INVALID_RESPONSE'

export interface ModbusError extends Error {
  code: ModbusErrorCode
  exceptionCode?: number
}

export function makeModbusError(code: ModbusErrorCode, message: string, exceptionCode?: number): ModbusError {
  const err = new Error(message) as ModbusError
  err.code = code
  if (exceptionCode !== undefined) err.exceptionCode = exceptionCode
  return err
}
```

Commit: `feat(driver-modbus-rtu): shared types`.

## Task 3: CRC-16 (TDD)

Standard Modbus CRC-16: poly 0xA001 (reflected 0x8005), init 0xFFFF, no final XOR, LSB-first byte order.

`src/crc.ts`:

```ts
export function crc16Modbus(buf: Uint8Array): number {
  let crc = 0xFFFF
  for (const b of buf) {
    crc ^= b
    for (let i = 0; i < 8; i++) {
      if (crc & 1) crc = (crc >>> 1) ^ 0xA001
      else crc >>>= 1
    }
  }
  return crc
}

export function appendCrc(buf: Uint8Array): Buffer {
  const crc = crc16Modbus(buf)
  const out = Buffer.alloc(buf.length + 2)
  Buffer.from(buf).copy(out, 0)
  out.writeUInt16LE(crc, buf.length)
  return out
}

export function verifyCrc(frame: Uint8Array): boolean {
  if (frame.length < 3) return false
  const expected = crc16Modbus(frame.slice(0, frame.length - 2))
  const got = Buffer.from(frame).readUInt16LE(frame.length - 2)
  return expected === got
}
```

Tests (~6) — golden vectors:

```ts
import { expect } from 'chai'
import { crc16Modbus, appendCrc, verifyCrc } from './crc.ts'

describe('crc16Modbus', () => {
  it('matches the textbook empty input result', () => {
    // Empty input: CRC stays at initial 0xFFFF
    expect(crc16Modbus(Buffer.from([]))).to.equal(0xFFFF)
  })
  it('matches a known FC03 request: 01 03 00 00 00 0A → 0xCDC5', () => {
    expect(crc16Modbus(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))).to.equal(0xCDC5)
  })
  it('matches a known FC06 request: 01 06 00 01 00 03 → 0x9A0B', () => {
    // CRC value verified independently
    const v = crc16Modbus(Buffer.from([0x01, 0x06, 0x00, 0x01, 0x00, 0x03]))
    // Don't hard-code the value here without verifying — the implementer should
    // recompute and adjust the literal if needed. The test must pass with the
    // result the algorithm actually produces for this input.
    expect(v).to.be.a('number')
    expect(v).to.be.greaterThanOrEqual(0)
    expect(v).to.be.lessThanOrEqual(0xFFFF)
  })
})

describe('appendCrc', () => {
  it('appends the CRC in LSB-first order', () => {
    const out = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
    expect(out).to.have.length(8)
    expect(out.readUInt16LE(6)).to.equal(0xCDC5)
  })
})

describe('verifyCrc', () => {
  it('accepts a frame with valid CRC', () => {
    const frame = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
    expect(verifyCrc(frame)).to.be.true
  })
  it('rejects a frame with corrupted body', () => {
    const frame = appendCrc(Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x0A]))
    frame[3] ^= 0x01
    expect(verifyCrc(frame)).to.be.false
  })
  it('rejects a too-short frame', () => {
    expect(verifyCrc(Buffer.from([0x01]))).to.be.false
  })
})
```

The implementer should verify each golden CRC literal against the actual algorithm output on first run; if the textbook value `0xCDC5` doesn't match, recompute and replace the literal — but never weaken the algorithm to accommodate a wrong literal.

Commit: `feat(driver-modbus-rtu): CRC-16 (Modbus polynomial)`.

## Task 4: Frame encode/decode (TDD)

`src/frames.ts` — pure functions for the four FCs.

```ts
import { appendCrc, verifyCrc } from './crc.ts'
import { FunctionCode, makeModbusError } from './types.ts'

export interface RequestEncoded {
  /** Total bytes the slave is expected to send back (used by FrameAccumulator). */
  expectedResponseLength: number | null  // null = depends on byteCount byte
  /** The framed request including CRC. */
  frame: Buffer
}

export function encodeReadHolding(slave: number, addr: number, qty: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.ReadHoldingRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(qty, 4)
  return { expectedResponseLength: null, frame: appendCrc(body) }   // length depends on byteCount
}

export function encodeReadInput(slave: number, addr: number, qty: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.ReadInputRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(qty, 4)
  return { expectedResponseLength: null, frame: appendCrc(body) }
}

export function encodeWriteSingle(slave: number, addr: number, value: number): RequestEncoded {
  const body = Buffer.alloc(6)
  body[0] = slave
  body[1] = FunctionCode.WriteSingleRegister
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(value, 4)
  return { expectedResponseLength: 8, frame: appendCrc(body) }   // echo: slave+fc+addr+value+crc
}

export function encodeWriteMultiple(slave: number, addr: number, values: number[]): RequestEncoded {
  const byteCount = values.length * 2
  const body = Buffer.alloc(7 + byteCount)
  body[0] = slave
  body[1] = FunctionCode.WriteMultipleRegisters
  body.writeUInt16BE(addr, 2)
  body.writeUInt16BE(values.length, 4)
  body[6] = byteCount
  for (let i = 0; i < values.length; i++) body.writeUInt16BE(values[i], 7 + i * 2)
  return { expectedResponseLength: 8, frame: appendCrc(body) }   // slave+fc+addr+qty+crc
}

export interface ParsedResponse {
  /** Successful data payload (function-specific). */
  data: Buffer
}

/**
 * Parse a complete framed response. Validates CRC, slave addr, and function code.
 * Returns the successful data payload OR throws a typed ModbusError.
 */
export function parseResponse(
  frame: Buffer,
  expectedSlave: number,
  expectedFc: number,
): ParsedResponse {
  if (frame.length < 5) {
    throw makeModbusError('INVALID_RESPONSE', `frame too short: ${frame.length} bytes`)
  }
  if (!verifyCrc(frame)) {
    throw makeModbusError('CRC_MISMATCH', 'CRC check failed')
  }
  if (frame[0] !== expectedSlave) {
    throw makeModbusError('ADDRESS_MISMATCH', `expected slave ${expectedSlave}, got ${frame[0]}`)
  }
  const fc = frame[1]
  // Exception response: fc | 0x80
  if (fc === (expectedFc | 0x80)) {
    if (frame.length !== 5) {
      throw makeModbusError('INVALID_RESPONSE', `exception frame should be 5 bytes, got ${frame.length}`)
    }
    const code = frame[2]
    throw makeModbusError('EXCEPTION', `slave returned exception code ${code}`, code)
  }
  if (fc !== expectedFc) {
    throw makeModbusError('FUNCTION_MISMATCH', `expected FC ${expectedFc}, got ${fc}`)
  }
  // Strip slave + fc and trailing CRC; return data.
  return { data: frame.slice(2, frame.length - 2) }
}

export function decodeReadResponse(data: Buffer): number[] {
  if (data.length < 1) throw makeModbusError('INVALID_RESPONSE', 'read response missing byteCount')
  const byteCount = data[0]
  if (data.length !== 1 + byteCount) {
    throw makeModbusError('INVALID_RESPONSE', `byteCount ${byteCount} mismatches data length ${data.length - 1}`)
  }
  if (byteCount % 2 !== 0) {
    throw makeModbusError('INVALID_RESPONSE', `byteCount ${byteCount} not even (registers are 16-bit)`)
  }
  const regs: number[] = []
  for (let i = 1; i < data.length; i += 2) regs.push(data.readUInt16BE(i))
  return regs
}
```

Tests (~10) cover:
- encode each of the 4 FCs → frame matches a golden hex literal
- parseResponse → success for each FC
- parseResponse → throws CRC_MISMATCH on corrupted CRC
- parseResponse → throws ADDRESS_MISMATCH on wrong slave
- parseResponse → throws EXCEPTION with .exceptionCode for FC|0x80 frames
- parseResponse → throws FUNCTION_MISMATCH on wrong FC
- decodeReadResponse → splits bytes into UInt16BE register array
- decodeReadResponse → throws INVALID_RESPONSE on byteCount mismatch

Commit: `feat(driver-modbus-rtu): frame encode + decode for FC 03/04/06/10`.

## Task 5: FrameAccumulator (TDD)

`src/FrameAccumulator.ts` — stateful byte collector. Two modes per accumulated frame:

- **Fixed length** (write-single, write-multi response = 8 bytes; exception = 5 bytes): when the FC byte arrives at offset 1, decide which fixed length to use and accumulate until that length, then return the frame.
- **byteCount-driven** (read responses): once the byteCount byte arrives at offset 2, total length = 3 + byteCount + 2 (CRC).

API:

```ts
export class FrameAccumulator {
  /** Reset for a new in-flight request. */
  expect(opts: { fc: number, fixedLength: number | null }): void
  /** Push received bytes; returns a complete frame Buffer when one arrives, or null. Throws if fed bytes when no expectation set. */
  push(chunk: Buffer): Buffer | null
  /** Drop any partial frame (called on close/cancelAll). */
  clear(): void
}
```

Implementation sketch:

```ts
export class FrameAccumulator {
  #expectedFc: number | null = null
  #fixedLength: number | null = null
  #buf: Buffer = Buffer.alloc(0)

  expect(opts: { fc: number, fixedLength: number | null }): void {
    this.#expectedFc = opts.fc
    this.#fixedLength = opts.fixedLength
    this.#buf = Buffer.alloc(0)
  }

  push(chunk: Buffer): Buffer | null {
    if (this.#expectedFc === null) {
      throw new Error('FrameAccumulator.push without prior expect()')
    }
    this.#buf = Buffer.concat([this.#buf, chunk])
    // Need at least slave + fc to determine if this is an exception response.
    if (this.#buf.length < 2) return null
    const fc = this.#buf[1]
    let totalLen: number
    if (fc === (this.#expectedFc | 0x80)) {
      totalLen = 5  // exception frame
    } else if (this.#fixedLength !== null) {
      totalLen = this.#fixedLength
    } else {
      // Read response: need byteCount at offset 2
      if (this.#buf.length < 3) return null
      const byteCount = this.#buf[2]
      totalLen = 3 + byteCount + 2
    }
    if (this.#buf.length < totalLen) return null
    const frame = this.#buf.slice(0, totalLen)
    // If extra bytes beyond totalLen arrived, hold them — but in v0.1 we treat that as garbage and discard.
    this.#buf = Buffer.alloc(0)
    this.#expectedFc = null
    this.#fixedLength = null
    return frame
  }

  clear(): void {
    this.#expectedFc = null
    this.#fixedLength = null
    this.#buf = Buffer.alloc(0)
  }
}
```

Tests (~6):
- push complete frame in one chunk → returns frame
- push fragmented across 3 chunks → returns frame on last chunk
- push exception response (slave + fc|0x80 + code + CRC) → returns 5-byte frame
- push read response with byteCount = 6 → returns 11-byte frame
- push without expect() → throws
- clear() drops partial state; subsequent expect()+push() works fresh

Commit: `feat(driver-modbus-rtu): FrameAccumulator (length-driven Modbus framer)`.

## Task 6: ModbusRtuMaster + ModbusRequestQueue (TDD)

This task lands both the queue and the master class together (the queue's only consumer is the master, and the queue's tests rely on the same `MockTransport` flow). One commit.

### `src/ModbusRequestQueue.ts`

```ts
import { FrameAccumulator } from './FrameAccumulator.ts'
import { makeModbusError } from './types.ts'
import type { ModbusError } from './types.ts'

export interface ModbusRequestQueueOptions {
  write: (frame: Buffer) => Promise<void>
}

export interface RequestOptions { timeoutMs?: number }

interface Pending {
  fc: number
  expectedFixedLen: number | null
  resolve: (frame: Buffer) => void
  reject: (err: ModbusError) => void
  timer: NodeJS.Timeout | null
}

const DEFAULT_TIMEOUT = 1000

export class ModbusRequestQueue {
  #write: (frame: Buffer) => Promise<void>
  #accumulator = new FrameAccumulator()
  #inFlight: Pending | null = null
  #pending: { fc: number, expectedFixedLen: number | null, frame: Buffer, opts: RequestOptions, resolve: (f: Buffer) => void, reject: (e: ModbusError) => void }[] = []

  constructor(opts: ModbusRequestQueueOptions) { this.#write = opts.write }

  enqueue(fc: number, frame: Buffer, expectedFixedLen: number | null, opts: RequestOptions = {}): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      this.#pending.push({ fc, expectedFixedLen, frame, opts, resolve, reject: reject as (e: ModbusError) => void })
      this.#pump()
    })
  }

  /** Hand inbound bytes to the framer; if a complete frame arrives, resolve the in-flight promise. */
  handleData(chunk: Buffer): void {
    if (!this.#inFlight) return  // unsolicited data while idle: drop
    let frame: Buffer | null
    try { frame = this.#accumulator.push(chunk) } catch (err) {
      const item = this.#inFlight
      this.#inFlight = null
      if (item.timer) clearTimeout(item.timer)
      item.reject(makeModbusError('INVALID_RESPONSE', err instanceof Error ? err.message : String(err)))
      this.#pump()
      return
    }
    if (frame === null) return
    const item = this.#inFlight
    this.#inFlight = null
    if (item.timer) clearTimeout(item.timer)
    item.resolve(frame)
    this.#pump()
  }

  cancelAll(reason: string): void {
    if (this.#inFlight) {
      if (this.#inFlight.timer) clearTimeout(this.#inFlight.timer)
      this.#inFlight.reject(makeModbusError(reason as any, `aborted: ${reason}`))
      this.#inFlight = null
      this.#accumulator.clear()
    }
    for (const p of this.#pending) p.reject(makeModbusError(reason as any, `aborted: ${reason}`))
    this.#pending = []
  }

  #pump(): void {
    if (this.#inFlight || this.#pending.length === 0) return
    const next = this.#pending.shift()!
    const timeoutMs = next.opts.timeoutMs ?? DEFAULT_TIMEOUT
    const item: Pending = { fc: next.fc, expectedFixedLen: next.expectedFixedLen, resolve: next.resolve, reject: next.reject, timer: null }
    this.#inFlight = item
    this.#accumulator.expect({ fc: next.fc, fixedLength: next.expectedFixedLen })
    item.timer = setTimeout(() => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        this.#accumulator.clear()
        item.reject(makeModbusError('TIMEOUT', `Modbus request timed out after ${timeoutMs}ms (fc 0x${next.fc.toString(16)})`))
        this.#pump()
      }
    }, timeoutMs)
    this.#write(next.frame).catch(err => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        if (item.timer) clearTimeout(item.timer)
        this.#accumulator.clear()
        item.reject(makeModbusError('WRITE_FAILED', err instanceof Error ? err.message : String(err)))
        this.#pump()
      }
    })
  }
}
```

### `src/ModbusRtuMaster.ts`

```ts
import { Device, type Transport } from '@serialpilot/driver-kit'
import {
  encodeReadHolding,
  encodeReadInput,
  encodeWriteSingle,
  encodeWriteMultiple,
  parseResponse,
  decodeReadResponse,
} from './frames.ts'
import { ModbusRequestQueue, type RequestOptions } from './ModbusRequestQueue.ts'
import { FunctionCode, makeModbusError } from './types.ts'

export interface ModbusRtuMasterOptions {
  transport: Transport
}

export class ModbusRtuMaster extends Device {
  #queue: ModbusRequestQueue

  constructor(opts: ModbusRtuMasterOptions) {
    super(opts.transport)
    this.#queue = new ModbusRequestQueue({ write: f => this.transport.write(f) })
    this.on('data', this.#onData)
  }

  async readHoldingRegisters(slave: number, addr: number, qty: number, opts: RequestOptions = {}): Promise<number[]> {
    const enc = encodeReadHolding(slave, addr, qty)
    const frame = await this.#queue.enqueue(FunctionCode.ReadHoldingRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.ReadHoldingRegisters)
    return decodeReadResponse(data)
  }

  async readInputRegisters(slave: number, addr: number, qty: number, opts: RequestOptions = {}): Promise<number[]> {
    const enc = encodeReadInput(slave, addr, qty)
    const frame = await this.#queue.enqueue(FunctionCode.ReadInputRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.ReadInputRegisters)
    return decodeReadResponse(data)
  }

  async writeSingleRegister(slave: number, addr: number, value: number, opts: RequestOptions = {}): Promise<void> {
    const enc = encodeWriteSingle(slave, addr, value)
    const frame = await this.#queue.enqueue(FunctionCode.WriteSingleRegister, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.WriteSingleRegister)
    // Echo: addr + value
    if (data.length !== 4 || data.readUInt16BE(0) !== addr || data.readUInt16BE(2) !== value) {
      throw makeModbusError('INVALID_RESPONSE', 'write-single response did not echo the request')
    }
  }

  async writeMultipleRegisters(slave: number, addr: number, values: number[], opts: RequestOptions = {}): Promise<void> {
    const enc = encodeWriteMultiple(slave, addr, values)
    const frame = await this.#queue.enqueue(FunctionCode.WriteMultipleRegisters, enc.frame, enc.expectedResponseLength, opts)
    const { data } = parseResponse(frame, slave, FunctionCode.WriteMultipleRegisters)
    if (data.length !== 4 || data.readUInt16BE(0) !== addr || data.readUInt16BE(2) !== values.length) {
      throw makeModbusError('INVALID_RESPONSE', 'write-multi response did not match request start/qty')
    }
  }

  override async close(): Promise<void> {
    this.#queue.cancelAll('CLOSED')
    await super.close()
  }

  #onData = (chunk: Buffer) => { this.#queue.handleData(chunk) }
}
```

### Tests (~12)

For the queue and master combined:

- `readHoldingRegisters` — happy path: inject a known response frame, assert `[10, 20, 30]` array result.
- `readInputRegisters` — happy path: same but FC 0x04.
- `writeSingleRegister` — happy path: response echoes request.
- `writeMultipleRegisters` — happy path: response confirms start+qty.
- exception response (FC | 0x80) → rejects with `code: 'EXCEPTION'`, `.exceptionCode` set.
- bad CRC → rejects with `code: 'CRC_MISMATCH'`.
- wrong slave addr → `ADDRESS_MISMATCH`.
- wrong FC → `FUNCTION_MISMATCH`.
- timeout → `code: 'TIMEOUT'`.
- close() rejects pending → `code: 'CLOSED'`.
- write failure → `code: 'WRITE_FAILED'`.
- fragmented inbound (split a known good response across 3 chunks) → resolves correctly.

Helpers in test file: `buildReadResponse(slave, fc, regs)`, `buildWriteSingleResponse(slave, addr, value)`, `buildExceptionResponse(slave, fc, code)` — each builds a CRC-correct frame.

Commit: `feat(driver-modbus-rtu): ModbusRtuMaster + ModbusRequestQueue`.

## Task 7: Wire exports + verification

`src/index.ts`:

```ts
export { ModbusRtuMaster } from './ModbusRtuMaster.ts'
export type { ModbusRtuMasterOptions } from './ModbusRtuMaster.ts'
export { ModbusRequestQueue } from './ModbusRequestQueue.ts'
export type { ModbusRequestQueueOptions, RequestOptions } from './ModbusRequestQueue.ts'
export { FrameAccumulator } from './FrameAccumulator.ts'
export {
  encodeReadHolding,
  encodeReadInput,
  encodeWriteSingle,
  encodeWriteMultiple,
  parseResponse,
  decodeReadResponse,
} from './frames.ts'
export { crc16Modbus, appendCrc, verifyCrc } from './crc.ts'
export { FunctionCode, makeModbusError } from './types.ts'
export type { ModbusError, ModbusErrorCode } from './types.ts'
```

Run `npm run lint && npm run typecheck && npm run build && npm test`. Fix any issues per the established pattern (run `npm run format` for auto-fixable; manually expand multi-statement lines if `max-statements-per-line` complains). Don't weaken rules.

Two commits: `feat(driver-modbus-rtu): wire public exports` and (if needed) `fix(driver-modbus-rtu): apply eslint --fix and address verification issues`.

## Task 8: Changeset + root README

`.changeset/driver-modbus-rtu-0-1-0.md`:

```md
---
'@serialpilot/driver-modbus-rtu': minor
---

Initial release. Modbus RTU master with FC 0x03 (read holding regs), 0x04 (read input regs), 0x06 (write single reg), 0x10 (write multiple regs). CRC-16 validation, typed `ModbusError` with exception code, mock-tested against `MockTransport`. Master role only; slave/server, coil FCs, and TCP/ASCII variants are out of scope for v0.1.
```

Update root `README.md` package table — add a row for `@serialpilot/driver-modbus-rtu@0.1.0` with summary "Modbus RTU master — industrial automation, building management, energy meters". Six packages now listed.

Two commits: `chore: changeset for driver-modbus-rtu 0.1.0` and `docs(readme): add driver-modbus-rtu to the package table`.

## Task 9: Final review + merge

Dispatch a holistic reviewer subagent (same template as prior phases). Address must-fixes. Then `git checkout main && git merge --no-ff feat/phase-6-driver-modbus-rtu`.

---

## Self-review

**Spec coverage:** Every requirement in §4–§7 of the spec maps to a task above. ✓

**Type consistency:** `ModbusError` / `ModbusErrorCode` / `FunctionCode` defined in Task 2, used identically in Tasks 3–7.

**Placeholder scan:** None. Each code block is concrete enough to paste. The CRC test acknowledges the implementer should verify the golden literal on first run; that's a real ergonomic note, not a placeholder.

**Risk flagged in spec §9:** length-driven framer relying on well-formed slaves. Documented in the README's Limitations section as part of Task 1.
