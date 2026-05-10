# Phase 7 — `RequestQueue` extraction to `@serialpilot/driver-kit@0.5.0`

**Date:** 2026-05-10
**Author:** Ritesh Rana
**Status:** Approved

## 1. Goal

Eliminate four nearly-identical request-queue implementations by promoting a generic `RequestQueue<TResp>` to `@serialpilot/driver-kit`. Refactor `drivers/{grbl,esp-flasher,at,modbus-rtu}` to consume it. No public API change for any driver — the existing per-driver queue files become thin wrappers around the kit's queue plus their domain-specific recognition code.

## 2. Why now

Three independent reviewers (Phases 3, 5, 6) flagged this as accumulating tech debt. Phase 6 just shipped the fourth queue copy (`ModbusRequestQueue`). Adding any future queue-based driver (AT v0.2 SMS, Modbus slave, ELM327, …) would mean a fifth copy. The four existing queues share: pending/in-flight FIFO, per-call timeout, write-failure handling, `cancelAll`. Differences are confined to driver-specific recognition (line classifier for GRBL, opcode matching for ESP, line accumulation for AT, frame accumulation for Modbus) — recognition stays per-driver; only mechanics move to the kit.

## 3. Non-goals

- No public API change for any driver. Existing tests are the contract; behaviour preservation is verifiable via the test suite.
- No new feature work. Pure refactor.
- No changes to driver-kit's existing exports beyond adding `RequestQueue`.
- Driver-kit promotion does **not** require all four drivers to bump. The drivers just point at kit 0.5.0 via the workspace `*` resolver and inherit the new export.

## 4. Public API of `RequestQueue<TResp>`

```ts
/** Generic request/response queue. The driver decides when a response is "complete"
 *  by calling resolveCurrent() / rejectCurrent() — the queue owns FIFO, timeouts,
 *  write-failure handling, and cancelAll. */
export class RequestQueue<TResp> {
  constructor(opts?: RequestQueueOptions)

  /** Enqueue a write. Resolves with TResp once the driver calls resolveCurrent
   *  while this item is in-flight. Rejects on resolveCurrent-with-Error,
   *  rejectCurrent, timeout, write failure, or cancelAll. */
  enqueue(write: () => Promise<void>, opts?: { timeoutMs?: number }): Promise<TResp>

  /** Resolve the oldest in-flight item with `value`. No-op if none in flight. */
  resolveCurrent(value: TResp): void

  /** Reject the oldest in-flight item with `err`. No-op if none in flight. */
  rejectCurrent(err: Error): void

  /** Reject every pending and in-flight item with `Error(reason)` (or pass an Error). */
  cancelAll(reason: string | Error): void

  /** Number of items currently in flight (0 when idle). */
  readonly inFlight: number
}

export interface RequestQueueOptions {
  /** Max items in flight at once. Default 1. GRBL uses >1 for buffer streaming. */
  maxInFlight?: number
}
```

`maxInFlight > 1` semantics: writes are issued as soon as the in-flight count drops below the limit; `resolveCurrent`/`rejectCurrent` always operate on the **oldest** in-flight item (FIFO). This matches GRBL's existing behaviour where multiple G-code lines can be in flight against the planner buffer.

## 5. Driver wrapper sketches

Each driver keeps its existing queue file as a thin wrapper. Public API to the driver class is unchanged.

### GRBL (`drivers/grbl/src/CommandQueue.ts`)

```ts
import { RequestQueue } from '@serialpilot/driver-kit'

export class CommandQueue {
  #q: RequestQueue<void>
  #write: (line: string) => Promise<void>

  constructor(opts: { write: (line: string) => Promise<void>, maxInFlight?: number }) {
    this.#write = opts.write
    this.#q = new RequestQueue<void>({ maxInFlight: opts.maxInFlight ?? 1 })
  }

  enqueue(line: string, opts?: { timeoutMs?: number }): Promise<void> {
    return this.#q.enqueue(() => this.#write(line), opts)
  }

  handleOk(): void { this.#q.resolveCurrent() }
  handleError(code: number, message: string): void {
    const err = Object.assign(new Error(message), { code })
    this.#q.rejectCurrent(err)
  }
  cancelAll(reason: string): void { this.#q.cancelAll(reason) }
}
```

### ESP (`drivers/esp-flasher/src/BinaryCommandQueue.ts`)

```ts
import { RequestQueue } from '@serialpilot/driver-kit'

export class BinaryCommandQueue {
  #q = new RequestQueue<Response>()
  #write: (frame: Buffer) => Promise<void>
  #expectedOpcode: number | null = null

  constructor(opts: { write: (frame: Buffer) => Promise<void> }) { this.#write = opts.write }

  enqueue(opcode: number, frame: Buffer, opts?: { timeoutMs?: number }): Promise<Response> {
    return this.#q.enqueue(async () => {
      this.#expectedOpcode = opcode
      await this.#write(frame)
    }, opts)
  }

  handleResponse(r: Response): void {
    if (this.#expectedOpcode === null || r.opcode !== this.#expectedOpcode) return  // ignore
    this.#expectedOpcode = null
    if (r.status !== 0) {
      const err = Object.assign(new Error(`ESP ROM error (opcode 0x${r.opcode.toString(16)} status 0x${r.status.toString(16)})`), { status: r.status })
      this.#q.rejectCurrent(err)
    } else {
      this.#q.resolveCurrent(r)
    }
  }

  cancelAll(reason: string): void {
    this.#expectedOpcode = null
    this.#q.cancelAll(reason)
  }
}
```

### AT (`drivers/at/src/AtCommandQueue.ts`)

```ts
import { RequestQueue } from '@serialpilot/driver-kit'

export class AtCommandQueue {
  #q = new RequestQueue<AtResponse>()
  #write: (raw: string) => Promise<void>
  #echo: boolean
  #lines: string[] = []
  #cmd: string | null = null
  #awaitingEcho = false

  enqueue(cmd: string, opts?: { timeoutMs?: number }): Promise<AtResponse> {
    return this.#q.enqueue(async () => {
      this.#cmd = cmd
      this.#lines = []
      this.#awaitingEcho = this.#echo
      await this.#write(`${cmd}\r\n`)
    }, { timeoutMs: opts?.timeoutMs ?? DEFAULT_TIMEOUT })
  }

  handleLine(line: string): void {
    if (!this.#q.inFlight) return
    if (this.#awaitingEcho) {
      this.#awaitingEcho = false
      if (line === this.#cmd) return
    }
    const final = parseFinalResult(line)
    if (!final) { this.#lines.push(line); return }
    if (final.kind === 'ok') {
      this.#q.resolveCurrent({ lines: this.#lines, finalResult: 'OK' })
    } else {
      // build error...
      this.#q.rejectCurrent(makeAtError(...))
    }
  }

  get isInFlight(): boolean { return this.#q.inFlight > 0 }
  cancelAll(reason: string): void { this.#q.cancelAll(reason) }
}
```

### Modbus (`drivers/modbus-rtu/src/ModbusRequestQueue.ts`)

```ts
import { RequestQueue } from '@serialpilot/driver-kit'

export class ModbusRequestQueue {
  #q = new RequestQueue<Buffer>()
  #write: (frame: Buffer) => Promise<void>
  #accumulator = new FrameAccumulator()

  enqueue(fc: number, frame: Buffer, expectedFixedLen: number | null, opts?: RequestOptions): Promise<Buffer> {
    return this.#q.enqueue(async () => {
      this.#accumulator.expect({ fc, fixedLength: expectedFixedLen })
      await this.#write(frame)
    }, { timeoutMs: opts?.timeoutMs ?? DEFAULT_TIMEOUT })
  }

  handleData(chunk: Buffer): void {
    if (!this.#q.inFlight) return
    let frame: Buffer | null
    try { frame = this.#accumulator.push(chunk) }
    catch (err) {
      this.#accumulator.clear()
      this.#q.rejectCurrent(makeModbusError('INVALID_RESPONSE', err instanceof Error ? err.message : String(err)))
      return
    }
    if (frame === null) return
    this.#q.resolveCurrent(frame)
  }

  cancelAll(reason: ModbusErrorCode): void {
    this.#accumulator.clear()
    this.#q.cancelAll(makeModbusError(reason, `Modbus request aborted: ${reason}`))
  }
}
```

## 6. Test strategy

- **The existing test suites are the contract.** All 246 tests across the four driver test files must continue to pass with no modification.
- The kit gets a new test file `RequestQueue.test.ts` covering the queue mechanics in isolation — pending/in-flight ordering, timeout, cancelAll, write failure, maxInFlight > 1, resolveCurrent/rejectCurrent FIFO ordering. ~10 new tests.
- Total expected after Phase 7: 246 + ~10 = ~256 tests passing.

## 7. Risks

- **Behavioural drift during refactor.** Mitigated by keeping each existing queue test suite intact; if any test fails after a refactor, the wrapper has diverged from the original behaviour.
- **maxInFlight > 1 ordering.** GRBL is the only driver using this. The generic `RequestQueue` must guarantee `resolveCurrent` resolves the **oldest** in-flight item, matching the existing GRBL semantics. Will be tested with a dedicated test in `RequestQueue.test.ts`.
- **`cancelAll` reason types.** Modbus passes `ModbusErrorCode` (typed string union) as the reason to get a typed `ModbusError` back; AT/GRBL/ESP pass plain strings. The kit's `RequestQueue.cancelAll(reason: string | Error)` accepts both — when given a string, wraps in `new Error(reason)`; when given an Error, uses it directly. Modbus's wrapper converts its typed-code reason into a `ModbusError` before passing to the kit.

## 8. Success criteria

- `@serialpilot/driver-kit@0.5.0` exports `RequestQueue<TResp>`.
- All four driver queue files have shrunk by 50%+ (LOC), now consuming the kit's queue.
- All 246 existing tests pass unchanged. ~10 new RequestQueue tests pass.
- Lint/typecheck/build clean across all 6 packages.
- ≥ 90% line coverage on the new `RequestQueue.ts` and on every refactored queue file.
