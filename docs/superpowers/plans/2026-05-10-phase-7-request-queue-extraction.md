# Phase 7 — `RequestQueue` extraction Implementation Plan

> Implements `docs/superpowers/specs/2026-05-10-request-queue-extraction-design.md`.

**Goal:** Promote a generic `RequestQueue<TResp>` to `@serialpilot/driver-kit@0.5.0` and refactor all four drivers (GRBL, ESP-flasher, AT, Modbus-RTU) to consume it. No public API change for any driver. The 246 existing tests are the contract — every one must keep passing.

**Repo state at start:** `main` at `1409f32` (Phase 6 merge). 6 publishable packages, 246 tests passing.

---

## Task 1: Add `RequestQueue<TResp>` to driver-kit (TDD)

**Files:** Create `packages/driver-kit/src/RequestQueue.ts`, `packages/driver-kit/src/RequestQueue.test.ts`.

### Test surface (~10 tests)

```ts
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
```

### Implementation

```ts
// packages/driver-kit/src/RequestQueue.ts

export interface RequestQueueOptions {
  /** Max items in flight at once. Default 1. */
  maxInFlight?: number
}

export interface EnqueueOptions {
  /** Reject the request after this many ms (default: no timeout). */
  timeoutMs?: number
}

interface Item<TResp> {
  write: () => Promise<void>
  resolve: (v: TResp) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout | null
  isInFlight: boolean
}

export class RequestQueue<TResp> {
  #maxInFlight: number
  /** FIFO of all items: pending then in-flight. In-flight items are at the front. */
  #items: Item<TResp>[] = []
  #inFlightCount = 0

  constructor(opts: RequestQueueOptions = {}) {
    this.#maxInFlight = opts.maxInFlight ?? 1
  }

  get inFlight(): number {
    return this.#inFlightCount
  }

  enqueue(write: () => Promise<void>, opts: EnqueueOptions = {}): Promise<TResp> {
    return new Promise<TResp>((resolve, reject) => {
      const item: Item<TResp> = {
        write,
        resolve,
        reject,
        timer: null,
        isInFlight: false,
      }
      if (opts.timeoutMs !== undefined) {
        item.timer = setTimeout(() => {
          if (this.#removeItem(item)) {
            item.reject(new Error(`Request timeout after ${opts.timeoutMs}ms`))
          }
        }, opts.timeoutMs)
      }
      this.#items.push(item)
      this.#pump()
    })
  }

  resolveCurrent(value: TResp): void {
    const item = this.#firstInFlight()
    if (!item) return
    this.#removeItem(item)
    item.resolve(value)
    this.#pump()
  }

  rejectCurrent(err: Error): void {
    const item = this.#firstInFlight()
    if (!item) return
    this.#removeItem(item)
    item.reject(err)
    this.#pump()
  }

  cancelAll(reason: string | Error): void {
    const err = reason instanceof Error ? reason : new Error(reason)
    const items = this.#items
    this.#items = []
    this.#inFlightCount = 0
    for (const item of items) {
      if (item.timer) clearTimeout(item.timer)
      item.reject(err)
    }
  }

  /** Remove an item from #items and decrement #inFlightCount if it was in flight.
   *  Returns true if the item was present (i.e. has not already been resolved/rejected). */
  #removeItem(item: Item<TResp>): boolean {
    const idx = this.#items.indexOf(item)
    if (idx < 0) return false
    if (item.isInFlight) this.#inFlightCount -= 1
    if (item.timer) clearTimeout(item.timer)
    this.#items.splice(idx, 1)
    return true
  }

  #firstInFlight(): Item<TResp> | null {
    for (const item of this.#items) {
      if (item.isInFlight) return item
    }
    return null
  }

  #pump(): void {
    while (this.#inFlightCount < this.#maxInFlight) {
      const next = this.#items.find(i => !i.isInFlight)
      if (!next) return
      next.isInFlight = true
      this.#inFlightCount += 1
      next.write().catch(err => {
        if (this.#removeItem(next)) {
          next.reject(err instanceof Error ? err : new Error(String(err)))
          this.#pump()
        }
      })
    }
  }
}
```

### Verify + commit

```bash
npx mocha packages/driver-kit/src/RequestQueue.test.ts   # expect 11 passing
git add packages/driver-kit/src/RequestQueue.ts packages/driver-kit/src/RequestQueue.test.ts
git commit -m "feat(driver-kit): generic RequestQueue<TResp>"
```

---

## Task 2: driver-kit 0.5.0 release marker

- Bump `packages/driver-kit/package.json` `0.4.0 → 0.5.0`
- Append CHANGELOG entry
- Add `RequestQueue` to `packages/driver-kit/src/index.ts` exports
- Add bullet to `packages/driver-kit/README.md` "What's exported"
- Build dist (`npm run build` from kit dir or root)
- Create `.changeset/driver-kit-0-5-0.md`

Commit: `feat(driver-kit): RequestQueue<TResp> + 0.5.0 release marker`.

---

## Task 3: Refactor GRBL CommandQueue

Replace `drivers/grbl/src/CommandQueue.ts` body with the wrapper sketch in spec §5. Public API unchanged: `enqueue(line, opts)`, `handleOk()`, `handleError(code, message)`, `cancelAll(reason)`. Internal `#queue: RequestQueue<void>` does the FIFO/timeout/cancel work. The constructor's `maxInFlight` option threads through.

Verify:
```bash
npx mocha drivers/grbl/src/*.test.ts
```
Expect: same pass count as before (the GRBL tests don't change).

Commit: `refactor(driver-grbl): consume @serialpilot/driver-kit RequestQueue`.

---

## Task 4: Refactor ESP BinaryCommandQueue

Replace `drivers/esp-flasher/src/BinaryCommandQueue.ts` body. Per spec §5: opcode-match check stays in the wrapper (`handleResponse` ignores responses with the wrong opcode). The wrapper holds `#expectedOpcode` state cleared after resolve/reject.

Verify:
```bash
npx mocha drivers/esp-flasher/src/*.test.ts
```

Commit: `refactor(driver-esp-flasher): consume @serialpilot/driver-kit RequestQueue`.

---

## Task 5: Refactor AT AtCommandQueue

Replace `drivers/at/src/AtCommandQueue.ts` body. Per spec §5: multi-line accumulation + echo handling stays in the wrapper. The `isInFlight` getter delegates to `this.#q.inFlight > 0`. Default timeout (1000ms) stays in the wrapper.

Verify:
```bash
npx mocha drivers/at/src/*.test.ts
```

Commit: `refactor(driver-at): consume @serialpilot/driver-kit RequestQueue`.

---

## Task 6: Refactor Modbus ModbusRequestQueue

Replace `drivers/modbus-rtu/src/ModbusRequestQueue.ts` body. Per spec §5: `FrameAccumulator` stays in the wrapper. `cancelAll` builds a typed `ModbusError` and passes it as an `Error` to `RequestQueue.cancelAll(err)` — this preserves the existing typed-code contract.

Verify:
```bash
npx mocha drivers/modbus-rtu/src/*.test.ts
```

Commit: `refactor(driver-modbus-rtu): consume @serialpilot/driver-kit RequestQueue`.

---

## Task 7: Whole-repo verification

`npm run lint && npm run typecheck && npm run build && npm test`. Expected: 246 + ~11 ≈ ~257 tests passing. All driver test counts unchanged. Coverage on new `RequestQueue.ts` ≥ 90%; coverage on each refactored queue file ≥ 90% (likely higher since the file is now smaller).

Address any auto-fixable lint issues. Address coverage gaps if any are below 90%.

Commit: `fix: address phase 7 verification issues` (if needed).

---

## Task 8: Final review + merge

Dispatch holistic reviewer subagent. Address must-fix items. Then `git checkout main && git merge --no-ff feat/phase-7-request-queue`.

---

## Self-review

**Spec coverage:** Every requirement from spec §4–§7 maps to a task. ✓

**Type consistency:** `RequestQueue<TResp>` defined in Task 1; consumed identically in Tasks 3–6. The `cancelAll(reason: string | Error)` accept-both signature is honoured by Modbus's wrapper (passes `Error`) and the others (pass `string`).

**Risk mitigation:** Behaviour preservation is verified by the existing test suites (246 tests). If any test fails post-refactor, the wrapper has drifted.
