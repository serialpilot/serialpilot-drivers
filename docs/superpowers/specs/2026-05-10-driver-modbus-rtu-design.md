# `@serialpilot/driver-modbus-rtu` v0.1 — Modbus RTU master

**Date:** 2026-05-10
**Author:** Ritesh Rana
**Status:** Approved
**Related repo:** `serialpilot/serialpilot-drivers` · depends on `@serialpilot/driver-kit@0.4.0`

## 1. Goal

Ship `@serialpilot/driver-modbus-rtu@0.1.0` — a typed, mock-testable Modbus RTU **master** driver. Targets industrial automation, building management, and energy/utility metering. Differentiates from the entrenched `modbus-serial` package on three axes: (1) full TypeScript typing of registers and exceptions, (2) `MockTransport`-based tests with no hardware required, (3) clean composition with `@serialpilot/driver-kit` instead of bundling its own port lifecycle.

## 2. Non-goals (v0.1)

- **Slave/server role.** v0.1 is master only.
- **Coil function codes** (FC 0x01, 0x02, 0x05, 0x0F). Holding/input registers cover ~80% of real-world Modbus traffic; coils added in v0.2.
- **Diagnostic FCs** (0x07, 0x08, 0x0B, 0x0C). Niche; deferred.
- **Modbus over TCP / ASCII.** RTU only — TCP is a different framing model and a different package.
- **Strict 3.5-char-time inter-frame silence.** v0.1 uses length-driven framing (read response length from FC + byte-count) plus a per-call timeout. Inter-frame silence as a strict frame delimiter is impractical at the OS-buffer level for most Node.js use cases.
- **Broadcast writes** (slave addr 0). Defer.

## 3. Repository layout

```
drivers/modbus-rtu/
├── src/
│   ├── index.ts
│   ├── ModbusRtuMaster.ts
│   ├── ModbusRtuMaster.test.ts
│   ├── ModbusRequestQueue.ts
│   ├── ModbusRequestQueue.test.ts
│   ├── FrameAccumulator.ts
│   ├── FrameAccumulator.test.ts
│   ├── frames.ts                 # encodeRequest + parseResponse
│   ├── frames.test.ts
│   ├── crc.ts                    # CRC-16 (Modbus polynomial)
│   ├── crc.test.ts
│   └── types.ts
├── package.json                  # @serialpilot/driver-modbus-rtu@0.1.0
├── tsconfig.json
├── README.md
└── CHANGELOG.md
```

No driver-kit changes required. (A future Phase 7 may extract a generic `RequestQueue<TReq, TResp>` once we have four queue copies.)

## 4. Public API

```ts
class ModbusRtuMaster extends Device {
  constructor(opts: { transport: Transport })

  /** FC 0x03 — read holding registers */
  readHoldingRegisters(slave: number, addr: number, qty: number, opts?: ReqOptions): Promise<number[]>

  /** FC 0x04 — read input registers */
  readInputRegisters(slave: number, addr: number, qty: number, opts?: ReqOptions): Promise<number[]>

  /** FC 0x06 — write a single holding register */
  writeSingleRegister(slave: number, addr: number, value: number, opts?: ReqOptions): Promise<void>

  /** FC 0x10 — write multiple holding registers */
  writeMultipleRegisters(slave: number, addr: number, values: number[], opts?: ReqOptions): Promise<void>
}

interface ReqOptions { timeoutMs?: number }   // default 1000

interface ModbusError extends Error {
  code: ModbusErrorCode
  /** Present only when code === 'EXCEPTION' — the slave's exception code (0x01–0x04, …). */
  exceptionCode?: number
}

type ModbusErrorCode
  = | 'EXCEPTION'         // slave responded with FC|0x80 + exception code
    | 'CRC_MISMATCH'      // received frame with wrong CRC
    | 'ADDRESS_MISMATCH'  // response slave addr ≠ request slave addr
    | 'FUNCTION_MISMATCH' // response FC ≠ expected (and not exception)
    | 'TIMEOUT'           // no full frame within timeoutMs
    | 'CLOSED'            // device closed mid-request
    | 'WRITE_FAILED'      // transport.write() rejected
    | 'INVALID_RESPONSE'  // structurally malformed frame the parser couldn't make sense of
```

**Events:** inherited from `Device` (`'open' | 'close' | 'state' | 'error' | 'data'`). No additional events; Modbus RTU has no spontaneous slave-initiated traffic.

## 5. Internals

### Request/response framing

Modbus RTU master frame:

```
[slave(1)] [fc(1)] [data(N)] [crc-lo(1)] [crc-hi(1)]
```

CRC-16 (polynomial 0xA001, init 0xFFFF, lo-byte first) covers slave + fc + data.

Per-FC layouts implemented in `frames.ts`:

| FC | Request data | Response data |
|---|---|---|
| 0x03 | start (BE2), qty (BE2) | byteCount (1) + N×reg (BE2) |
| 0x04 | start (BE2), qty (BE2) | byteCount (1) + N×reg (BE2) |
| 0x06 | addr (BE2), value (BE2) | echoes request (addr + value) |
| 0x10 | start (BE2), qty (BE2), byteCount (1), N×value (BE2) | start (BE2), qty (BE2) |

Exception response: `[slave, fc|0x80, exceptionCode, crc-lo, crc-hi]` — fixed 5-byte length.

### `FrameAccumulator`

Length-driven framer. Receives `Buffer` chunks via `push(chunk)`; once enough bytes have arrived to determine the frame's expected length (which depends on the in-flight request's FC and the byte-count byte for read responses), returns a complete frame `Buffer` (or rejects with too-many-bytes if the peer sent garbage). Single-frame state — Modbus is strictly one-in-flight per master.

Length determination:
- For exception responses, total length is always 5 bytes (slave + fc-with-error-bit + exception + 2-byte CRC). FC determines if it's an exception (high bit set after the slave byte).
- For 0x03/0x04 read responses, total = 3 + byteCount + 2 (slave + fc + bc + data + CRC). byteCount is at offset 2.
- For 0x06 write-single, total = 8 (echoes request).
- For 0x10 write-multi, total = 8 (slave + fc + start + qty + CRC).

### `ModbusRequestQueue`

Promise-based, strictly serial (max 1 in flight). Same family as the GRBL/ESP/AT queues but with frame-aware response handling: the queue tells the accumulator the expected length-mode based on the request's FC; the accumulator returns either a complete frame Buffer or a parse error; queue resolves/rejects with typed `ModbusError`.

Hooks: `enqueue(slave, fc, data, opts) → Promise<Buffer>` (response data field, not the whole frame), `cancelAll(reason)`, `handleData(chunk)` (passes chunk to accumulator).

### `ModbusRtuMaster`

Wires `transport.on('data', …)` → `queue.handleData(chunk)`. Each public method calls `queue.enqueue(slave, fc, requestData)` and post-processes the response data into typed return values:

- `readHoldingRegisters/readInputRegisters` → splits the `byteCount + data` response into `number[]` (each register is BE2).
- `writeSingleRegister` → asserts the response echoes the request; resolves `void`.
- `writeMultipleRegisters` → asserts the response start+qty match the request; resolves `void`.

`close()` calls `queue.cancelAll('CLOSED')` then `super.close()`.

## 6. Error handling

- All runtime errors are typed `ModbusError` rejections of the public method.
- CRC validation is mandatory: any frame with wrong CRC rejects with `CRC_MISMATCH`.
- Slave/function-code mismatches reject with `ADDRESS_MISMATCH` / `FUNCTION_MISMATCH`.
- Slave exceptions (FC|0x80) reject with `EXCEPTION` and `.exceptionCode` set.
- No silent recovery; the queue does not retry. Caller decides whether to retry.

## 7. Testing

- Unit tests, mock-first against `@serialpilot/driver-kit`'s `MockTransport`.
- CRC-16 tested against known vectors (textbook examples + 5–10 real-frame samples).
- `frames.ts` table-tested per FC with golden request and response Buffers.
- `FrameAccumulator` tested for fragmented chunks and mid-frame flushes.
- Queue tests cover the same shape as prior driver queues (timeout, cancelAll, write failure).
- `ModbusRtuMaster` tests cover each public method's happy path + exception path + CRC failure path.
- Target ≥ 90% line coverage on every src file.
- ~30 new tests total.

## 8. Release & CI

Same as the rest of the repo. Single changeset. v0.1.0.

## 9. Risks

- **Length-driven framing assumes well-formed slaves.** A misbehaving slave that returns extra bytes after a valid frame could leak garbage into the next request's accumulator. Mitigation: accumulator clears state at the start of each new request.
- **No 3.5-char-time enforcement.** Real Modbus over RS-485 with multiple masters might lose frames; v0.1 is intended for the common single-master scenario.
- **Floating-point register values.** Modbus has no native float type; conventionally two consecutive 16-bit registers are interpreted as a 32-bit float (with vendor-specific byte ordering: ABCD vs CDAB vs BADC vs DCBA). v0.1 returns raw `number[]` — the caller decodes floats. v0.2 candidate: helpers `readFloat32(slave, addr, byteOrder?)`.

## 10. Success criteria

- `@serialpilot/driver-modbus-rtu@0.1.0` published.
- A user can `npm install serialpilot @serialpilot/driver-modbus-rtu` and read/write registers from a Modbus RTU slave in under 30 lines.
- ≥ 90% line coverage; CI green; no hardware required.
- Frame encode/decode survives a corpus of golden traces lifted from a real Modbus monitor session.
