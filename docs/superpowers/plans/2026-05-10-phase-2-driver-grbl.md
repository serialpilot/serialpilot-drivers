# Phase 2 — `@serialpilot/driver-grbl` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@serialpilot/driver-grbl` v0.1.0 — a depth-first GRBL 1.1 CNC controller driver. Decodes status reports, alarms, errors, and feedback messages; provides typed methods for `home()`, `jog()`, `streamGcode()`, `feedHold()`, `cycleStart()`, `softReset()`, `getStatus()`; exposes optional `pollStatus(intervalMs)` helper. Uses an internal `CommandQueue` for `ok/error` line responses and dispatches spontaneous lines (status/alarm/feedback) as events. Mock-tested against `MockTransport`; ≥ 90% line coverage. Read/write capable.

**Architecture:** `Grbl extends Device`. The transport pipes raw bytes; an internal `LineBuffer` (copied from driver-gps; will be promoted to driver-kit if a third driver needs it) splits on `\r\n` or `\n`. Each line is classified by `protocol.ts`: `ok` / `error:N` resolves the head of an internal `CommandQueue`; `<...>` is a status report (event); `ALARM:N` is an alarm (event); `[MSG:...]` is feedback (event); anything else surfaces as a `'parse-error'` event. Real-time commands (`?`, `!`, `~`, `\x18`) write a single byte without queueing.

**Tech Stack:** TypeScript strict · `@serialpilot/driver-kit` (workspace) · mocha + chai + nyc · tsx — same toolchain.

**Repo state at start:** `main` at `c6231a1` (Phase 1 merge). Working tree clean apart from a pre-existing unstaged `README.md` change at the repo root that is **not** part of this work — DO NOT touch it.

---

## File Structure

```
serialpilot-drivers/
└── drivers/grbl/
    ├── src/
    │   ├── index.ts
    │   ├── Grbl.ts
    │   ├── Grbl.test.ts
    │   ├── lineBuffer.ts          # copy of driver-gps LineBuffer
    │   ├── lineBuffer.test.ts
    │   ├── CommandQueue.ts        # internal ok/error request-response queue
    │   ├── CommandQueue.test.ts
    │   ├── protocol.ts            # line classifier
    │   ├── protocol.test.ts
    │   ├── parseStatus.ts
    │   ├── parseStatus.test.ts
    │   ├── alarms.ts              # GRBL 1.1 alarm code → message map
    │   ├── alarms.test.ts
    │   ├── errors.ts              # GRBL 1.1 error code → message map
    │   ├── errors.test.ts
    │   └── types.ts
    ├── package.json
    ├── tsconfig.json
    ├── README.md
    └── CHANGELOG.md
```

**File responsibilities:**
- `lineBuffer.ts` — same as driver-gps; CRLF/LF chunker.
- `parseStatus.ts` — `<Idle|MPos:0.000,0.000,0.000|FS:0,0|...>` → typed `Status`.
- `alarms.ts` / `errors.ts` — code → human-readable message (GRBL 1.1 reference).
- `protocol.ts` — line classifier that returns one of `{kind: 'ok'} | {kind: 'error', code} | {kind: 'status', data} | {kind: 'alarm', code} | {kind: 'feedback', message} | {kind: 'unknown', line}`.
- `CommandQueue.ts` — promise-based FIFO with timeout; `enqueue(line, opts) → Promise<void>` resolves on `ok`, rejects on `error:N` or timeout.
- `Grbl.ts` — `Device` subclass that wires transport's `'data'` events through `lineBuffer` → `protocol.classify` → either `CommandQueue` resolution or event emission. Exposes the public API.

---

## Task 1: Scaffold `@serialpilot/driver-grbl`

**Files:** `drivers/grbl/package.json`, `drivers/grbl/tsconfig.json`, `drivers/grbl/README.md`, `drivers/grbl/CHANGELOG.md`, `drivers/grbl/src/index.ts`

- [ ] **Step 1.1: Create `drivers/grbl/package.json`**

```json
{
  "name": "@serialpilot/driver-grbl",
  "version": "0.1.0",
  "description": "GRBL 1.1 CNC controller driver for serialpilot — typed status reports, command-queued G-code streaming, real-time control.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  },
  "files": ["dist/", "src/", "!src/**/*.test.ts"],
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist",
    "test": "mocha"
  },
  "dependencies": {
    "@serialpilot/driver-kit": "*"
  },
  "devDependencies": {
    "@types/node": "25.0.3"
  },
  "engines": { "node": ">=20.0.0" },
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/serialpilot/serialpilot-drivers.git",
    "directory": "drivers/grbl"
  },
  "publishConfig": { "access": "public" },
  "keywords": ["serialpilot", "driver", "grbl", "cnc", "gcode"]
}
```

- [ ] **Step 1.2: Create `drivers/grbl/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist",
    "noEmit": false,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "allowImportingTsExtensions": false,
    "rewriteRelativeImportExtensions": true
  },
  "include": ["src/**/*.ts"],
  "exclude": ["src/**/*.test.ts"]
}
```

- [ ] **Step 1.3: Create `drivers/grbl/README.md`**

````markdown
# @serialpilot/driver-grbl

GRBL 1.1 CNC controller driver for [SerialPilot](https://github.com/serialpilot/serialpilot).

Streams G-code with `ok`/`error` flow control, decodes `<...>` status reports, surfaces `ALARM:N` and `error:N` codes with human-readable messages, and exposes real-time commands (feed-hold, cycle-start, soft-reset) as one-shot byte writes that bypass the queue.

## Install

```sh
npm install serialpilot @serialpilot/driver-grbl
```

## Quick start

```ts
import { SerialPilot } from 'serialpilot'
import { Grbl } from '@serialpilot/driver-grbl'

const port = new SerialPilot({ path: '/dev/ttyUSB0', baudRate: 115200 })
const grbl = new Grbl({ transport: port })

grbl.on('status', s => console.log(s.state, s.mPos))
grbl.on('alarm', a => console.error(`ALARM ${a.code}: ${a.message}`))

await grbl.open()
await grbl.home()
await grbl.jog({ x: 10, feed: 500 })
await grbl.streamGcode(asyncIterable)
grbl.feedHold()
grbl.cycleStart()
const status = await grbl.getStatus()
await grbl.softReset()
```

## Events

| Event | Payload | Notes |
| --- | --- | --- |
| `'status'` | `Status` | `<...>` report — emit on every received status frame |
| `'alarm'` | `{code, message}` | `ALARM:N` |
| `'error'` | `Error` | Inherited from `Device`; surfaces transport errors |
| `'feedback'` | `{message}` | `[MSG:...]` lines |
| `'parse-error'` | `{reason, line}` | Unrecognized line content |
| Inherited | `'open' \| 'close' \| 'state' \| 'data'` | From `Device` |

## Polling

```ts
grbl.pollStatus(200) // ask for `?` every 200 ms; emits 'status' events
grbl.pollStatus(0)   // stop polling
```

## Limitations (v0.1)

- 1 in-flight command (no streaming buffer protocol). Configurable in a future minor.
- Soft-reset clears the local command queue (any pending `enqueue()` promises reject).
- Real-time commands are fire-and-forget — no acknowledgement awaited.

## License

MIT
````

- [ ] **Step 1.4: Create `drivers/grbl/CHANGELOG.md`**

```markdown
# @serialpilot/driver-grbl

## 0.1.0

### Minor Changes

- Initial release. GRBL 1.1 status decoder, alarm/error/feedback dispatch, internal CommandQueue, public methods home/jog/streamGcode/feedHold/cycleStart/softReset/getStatus, optional pollStatus helper. Mock-tested against MockTransport.
```

- [ ] **Step 1.5: Create placeholder `drivers/grbl/src/index.ts`**

```ts
export {}
```

- [ ] **Step 1.6: Refresh workspaces**

```bash
npm install
ls -la node_modules/@serialpilot/
```
Expected: three symlinks — `driver-kit`, `driver-gps`, `driver-grbl`.

- [ ] **Step 1.7: Commit**

```bash
git add drivers/grbl/ package-lock.json
git commit -m "feat(driver-grbl): scaffold package skeleton at v0.1.0"
```

DO NOT use `git add -A` (the unstaged root README must not be staged).

---

## Task 2: Shared types

**File:** Create `drivers/grbl/src/types.ts`

- [ ] **Step 2.1: Create `drivers/grbl/src/types.ts`**

```ts
export type GrblState =
  | 'Idle' | 'Run' | 'Hold' | 'Jog' | 'Alarm' | 'Door' | 'Check' | 'Home' | 'Sleep'

export interface Vec3 { x: number, y: number, z: number }

export interface Status {
  state: GrblState | string
  mPos?: Vec3
  wPos?: Vec3
  wco?: Vec3
  feed?: number
  spindle?: number
  /** Planner buffer slots available */
  plannerAvail?: number
  /** RX buffer bytes available */
  rxAvail?: number
  /** Pin state (e.g. 'XYZ' for limits, 'P' for probe) */
  pins?: string
  override?: { feed: number, rapid: number, spindle: number }
}

export interface AlarmInfo { code: number, message: string }
export interface ErrorInfo { code: number, message: string }
export interface FeedbackInfo { message: string }
export interface ParseError { reason: string, line: string }

export type ClassifiedLine =
  | { kind: 'ok' }
  | { kind: 'error', code: number, message: string }
  | { kind: 'status', data: Status }
  | { kind: 'alarm', code: number, message: string }
  | { kind: 'feedback', message: string }
  | { kind: 'unknown', line: string }
```

- [ ] **Step 2.2: Typecheck + commit**

```bash
cd drivers/grbl && npx tsc --noEmit && cd ../..
git add drivers/grbl/src/types.ts
git commit -m "feat(driver-grbl): shared types"
```

---

## Task 3: Line buffer

**Files:** Create `drivers/grbl/src/lineBuffer.ts`, `drivers/grbl/src/lineBuffer.test.ts`

This is a copy of driver-gps's LineBuffer. It will be promoted to `driver-kit` later if a third driver needs it; for now duplication is cheaper than the abstraction.

- [ ] **Step 3.1: Test (TDD)**

`drivers/grbl/src/lineBuffer.test.ts`:

```ts
import { expect } from 'chai'
import { LineBuffer } from './lineBuffer.ts'

describe('LineBuffer', () => {
  it('emits a complete line when CRLF arrives in one chunk', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('hello\r\n'))).to.deep.equal(['hello'])
  })
  it('joins fragments split across multiple chunks', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('he'))).to.deep.equal([])
    expect(lb.push(Buffer.from('llo\r\nwor'))).to.deep.equal(['hello'])
    expect(lb.push(Buffer.from('ld\r\n'))).to.deep.equal(['world'])
  })
  it('handles bare LF as a terminator', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('a\nb\n'))).to.deep.equal(['a', 'b'])
  })
  it('skips empty lines', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('\r\nfoo\r\n'))).to.deep.equal(['foo'])
  })
  it('clear() drops the buffered fragment', () => {
    const lb = new LineBuffer()
    lb.push(Buffer.from('partial'))
    lb.clear()
    expect(lb.push(Buffer.from('rest\r\n'))).to.deep.equal(['rest'])
  })
})
```

- [ ] **Step 3.2: Run, verify FAIL**

```bash
npx mocha drivers/grbl/src/lineBuffer.test.ts
```

- [ ] **Step 3.3: Implementation**

`drivers/grbl/src/lineBuffer.ts`:

```ts
export class LineBuffer {
  #pending = ''

  push(chunk: Buffer): string[] {
    this.#pending += chunk.toString('utf8')
    const out: string[] = []
    let idx: number
    while ((idx = this.#pending.indexOf('\n')) >= 0) {
      let line = this.#pending.slice(0, idx)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      this.#pending = this.#pending.slice(idx + 1)
      if (line.length > 0) out.push(line)
    }
    return out
  }

  clear(): void {
    this.#pending = ''
  }
}
```

- [ ] **Step 3.4: Verify PASS (5)**

- [ ] **Step 3.5: Commit**

```bash
git add drivers/grbl/src/lineBuffer.ts drivers/grbl/src/lineBuffer.test.ts
git commit -m "feat(driver-grbl): CRLF/LF line buffer (copy of driver-gps)"
```

---

## Task 4: Alarm + error code maps

**Files:** Create `drivers/grbl/src/alarms.ts`, `drivers/grbl/src/alarms.test.ts`, `drivers/grbl/src/errors.ts`, `drivers/grbl/src/errors.test.ts`

GRBL 1.1 reference codes. We don't need exhaustive error coverage in v0.1 — the most common 10 messages cover ~90% of real-world failures and unknowns fall back to a generic "Error N".

- [ ] **Step 4.1: Tests for alarms (TDD)**

`drivers/grbl/src/alarms.test.ts`:

```ts
import { expect } from 'chai'
import { alarmMessage } from './alarms.ts'

describe('alarmMessage', () => {
  it('returns the canonical message for known alarms', () => {
    expect(alarmMessage(1)).to.match(/hard limit/i)
    expect(alarmMessage(2)).to.match(/soft limit/i)
    expect(alarmMessage(3)).to.match(/reset.*motion/i)
    expect(alarmMessage(9)).to.match(/no limit switches|homing fail/i)
  })
  it('falls back to a generic message for unknown alarms', () => {
    expect(alarmMessage(99)).to.match(/unknown.*99/i)
  })
})
```

- [ ] **Step 4.2: Run, verify FAIL**

```bash
npx mocha drivers/grbl/src/alarms.test.ts
```

- [ ] **Step 4.3: Implement `drivers/grbl/src/alarms.ts`**

```ts
const ALARM_MESSAGES: Record<number, string> = {
  1: 'Hard limit triggered',
  2: 'Soft limit alarm',
  3: 'Reset while in motion',
  4: 'Probe fail (no contact)',
  5: 'Probe fail (initial state)',
  6: 'Homing fail (reset during)',
  7: 'Homing fail (safety door)',
  8: 'Homing fail (cycle pull-off)',
  9: 'Homing fail (no limit switches)',
  10: 'Homing fail (could not find limit)',
}

export function alarmMessage(code: number): string {
  return ALARM_MESSAGES[code] ?? `Unknown alarm ${code}`
}
```

- [ ] **Step 4.4: Verify PASS (2)**

- [ ] **Step 4.5: Tests for errors**

`drivers/grbl/src/errors.test.ts`:

```ts
import { expect } from 'chai'
import { errorMessage } from './errors.ts'

describe('errorMessage', () => {
  it('returns canonical messages for common errors', () => {
    expect(errorMessage(1)).to.match(/letter|gcode/i)
    expect(errorMessage(9)).to.match(/lock/i)
    expect(errorMessage(20)).to.match(/unsupported/i)
  })
  it('falls back to a generic message', () => {
    expect(errorMessage(999)).to.match(/unknown.*999/i)
  })
})
```

- [ ] **Step 4.6: Run, verify FAIL**

- [ ] **Step 4.7: Implement `drivers/grbl/src/errors.ts`**

```ts
const ERROR_MESSAGES: Record<number, string> = {
  1: 'Expected G-code letter not found',
  2: 'Bad number format in G-code',
  3: 'Invalid statement after $',
  4: 'Negative value where positive required',
  5: 'Homing not enabled in settings',
  6: 'Minimum step pulse must be > 0',
  7: 'EEPROM read fail; defaults loaded',
  8: 'Grbl is not idle',
  9: 'G-code locked while in alarm or jog state',
  20: 'Unsupported or invalid G-code command',
  21: 'More than one G-code command per modal group in block',
  22: 'Feed rate has not been set',
  23: 'G-code command requires an integer value',
  24: 'Two G-code commands attempted to use axis words at the same time',
  25: 'Repeated G-code word found in block',
  26: 'No axis words found in command block',
  27: 'Line number value is invalid',
  33: 'G-code command in motion mode is not allowed',
}

export function errorMessage(code: number): string {
  return ERROR_MESSAGES[code] ?? `Unknown error ${code}`
}
```

- [ ] **Step 4.8: Verify PASS (2 in errors)**

- [ ] **Step 4.9: Commit (one commit for both)**

```bash
git add drivers/grbl/src/alarms.ts drivers/grbl/src/alarms.test.ts \
        drivers/grbl/src/errors.ts drivers/grbl/src/errors.test.ts
git commit -m "feat(driver-grbl): alarm and error code maps"
```

---

## Task 5: parseStatus (TDD)

**Files:** Create `drivers/grbl/src/parseStatus.ts`, `drivers/grbl/src/parseStatus.test.ts`

GRBL 1.1 status format: `<State|Field1:value|Field2:value|...>`. Fields known to v0.1:
- `MPos:x,y,z` — machine position
- `WPos:x,y,z` — work position (only one of MPos or WPos appears)
- `WCO:x,y,z` — work coordinate offset
- `Bf:plan,rx` — buffer state
- `FS:feed,spindle` — feed and spindle
- `Pn:XYZ` — pin state string
- `Ov:f,r,s` — feed, rapid, spindle override percentages

Unknown fields are silently ignored (forward compat).

- [ ] **Step 5.1: Test (TDD)**

`drivers/grbl/src/parseStatus.test.ts`:

```ts
import { expect } from 'chai'
import { parseStatus } from './parseStatus.ts'

describe('parseStatus', () => {
  it('parses a textbook idle frame', () => {
    const s = parseStatus('<Idle|MPos:0.000,0.000,0.000|FS:0,0>')
    expect(s).to.not.be.null
    expect(s!.state).to.equal('Idle')
    expect(s!.mPos).to.deep.equal({ x: 0, y: 0, z: 0 })
    expect(s!.feed).to.equal(0)
    expect(s!.spindle).to.equal(0)
  })

  it('parses a complex run frame with overrides and pins', () => {
    const s = parseStatus('<Run|MPos:1.234,5.678,-2.5|FS:500,12000|Bf:15,128|Pn:XP|Ov:100,100,100|WCO:1.0,2.0,3.0>')
    expect(s!.state).to.equal('Run')
    expect(s!.mPos).to.deep.equal({ x: 1.234, y: 5.678, z: -2.5 })
    expect(s!.feed).to.equal(500)
    expect(s!.spindle).to.equal(12000)
    expect(s!.plannerAvail).to.equal(15)
    expect(s!.rxAvail).to.equal(128)
    expect(s!.pins).to.equal('XP')
    expect(s!.override).to.deep.equal({ feed: 100, rapid: 100, spindle: 100 })
    expect(s!.wco).to.deep.equal({ x: 1, y: 2, z: 3 })
  })

  it('parses a wPos-only frame', () => {
    const s = parseStatus('<Hold|WPos:5.5,0.0,0.0|FS:0,0>')
    expect(s!.state).to.equal('Hold')
    expect(s!.wPos).to.deep.equal({ x: 5.5, y: 0, z: 0 })
    expect(s!.mPos).to.be.undefined
  })

  it('preserves unknown state strings (forward compat)', () => {
    const s = parseStatus('<FuturisticMode|MPos:0,0,0>')
    expect(s!.state).to.equal('FuturisticMode')
  })

  it('ignores unknown fields silently', () => {
    const s = parseStatus('<Idle|FutureField:abc|MPos:0,0,0>')
    expect(s!.state).to.equal('Idle')
    expect(s!.mPos).to.deep.equal({ x: 0, y: 0, z: 0 })
  })

  it('returns null on missing < or >', () => {
    expect(parseStatus('Idle|MPos:0,0,0')).to.be.null
    expect(parseStatus('<Idle|MPos:0,0,0')).to.be.null
  })

  it('returns null on missing state segment', () => {
    expect(parseStatus('<>')).to.be.null
    expect(parseStatus('<|MPos:0,0,0>')).to.be.null
  })

  it('returns null when MPos has the wrong number of components', () => {
    expect(parseStatus('<Idle|MPos:0,0>')).to.be.null
  })
})
```

- [ ] **Step 5.2: Run, verify FAIL**

```bash
npx mocha drivers/grbl/src/parseStatus.test.ts
```

- [ ] **Step 5.3: Implement `drivers/grbl/src/parseStatus.ts`**

```ts
import type { Status, Vec3 } from './types.ts'

function parseVec3(value: string): Vec3 | null {
  const parts = value.split(',')
  if (parts.length !== 3) return null
  const [x, y, z] = parts.map(p => Number(p))
  if (![x, y, z].every(Number.isFinite)) return null
  return { x, y, z }
}

function num(s: string): number | null {
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseStatus(line: string): Status | null {
  if (!line.startsWith('<') || !line.endsWith('>')) return null
  const inner = line.slice(1, -1)
  if (inner.length === 0) return null
  const parts = inner.split('|')
  const state = parts[0]
  if (state.length === 0) return null
  const out: Status = { state }
  for (let i = 1; i < parts.length; i++) {
    const colon = parts[i].indexOf(':')
    if (colon < 0) continue
    const key = parts[i].slice(0, colon)
    const value = parts[i].slice(colon + 1)
    switch (key) {
      case 'MPos': {
        const v = parseVec3(value); if (!v) return null
        out.mPos = v; break
      }
      case 'WPos': {
        const v = parseVec3(value); if (!v) return null
        out.wPos = v; break
      }
      case 'WCO': {
        const v = parseVec3(value); if (!v) return null
        out.wco = v; break
      }
      case 'FS': {
        const fs = value.split(',')
        if (fs.length !== 2) return null
        const f = num(fs[0]); const s = num(fs[1])
        if (f === null || s === null) return null
        out.feed = f; out.spindle = s; break
      }
      case 'Bf': {
        const bf = value.split(',')
        if (bf.length !== 2) return null
        const p = num(bf[0]); const r = num(bf[1])
        if (p === null || r === null) return null
        out.plannerAvail = p; out.rxAvail = r; break
      }
      case 'Pn':
        out.pins = value; break
      case 'Ov': {
        const ov = value.split(',')
        if (ov.length !== 3) return null
        const f = num(ov[0]); const r = num(ov[1]); const s = num(ov[2])
        if (f === null || r === null || s === null) return null
        out.override = { feed: f, rapid: r, spindle: s }; break
      }
      // unknown: ignored
    }
  }
  return out
}
```

- [ ] **Step 5.4: Verify PASS (8)**

- [ ] **Step 5.5: Commit**

```bash
git add drivers/grbl/src/parseStatus.ts drivers/grbl/src/parseStatus.test.ts
git commit -m "feat(driver-grbl): parse GRBL 1.1 status frames"
```

---

## Task 6: Line classifier `protocol.ts` (TDD)

**Files:** Create `drivers/grbl/src/protocol.ts`, `drivers/grbl/src/protocol.test.ts`

- [ ] **Step 6.1: Test (TDD)**

`drivers/grbl/src/protocol.test.ts`:

```ts
import { expect } from 'chai'
import { classify } from './protocol.ts'

describe('classify', () => {
  it('recognizes ok', () => {
    expect(classify('ok').kind).to.equal('ok')
  })
  it('recognizes error:N', () => {
    const r = classify('error:9')
    expect(r.kind).to.equal('error')
    if (r.kind === 'error') {
      expect(r.code).to.equal(9)
      expect(r.message).to.match(/lock/i)
    }
  })
  it('recognizes ALARM:N', () => {
    const r = classify('ALARM:1')
    expect(r.kind).to.equal('alarm')
    if (r.kind === 'alarm') {
      expect(r.code).to.equal(1)
      expect(r.message).to.match(/hard limit/i)
    }
  })
  it('recognizes status frames', () => {
    const r = classify('<Idle|MPos:0,0,0|FS:0,0>')
    expect(r.kind).to.equal('status')
    if (r.kind === 'status') {
      expect(r.data.state).to.equal('Idle')
    }
  })
  it('recognizes [MSG:...] feedback', () => {
    const r = classify('[MSG:Reset to continue]')
    expect(r.kind).to.equal('feedback')
    if (r.kind === 'feedback') {
      expect(r.message).to.equal('Reset to continue')
    }
  })
  it('returns unknown for unrecognized lines', () => {
    const r = classify('Grbl 1.1f [\'$\' for help]')
    expect(r.kind).to.equal('unknown')
  })
  it('returns unknown for malformed status frames', () => {
    const r = classify('<Idle|MPos:0,0>')   // bad MPos
    expect(r.kind).to.equal('unknown')
  })
  it('returns unknown when error code is non-numeric', () => {
    expect(classify('error:abc').kind).to.equal('unknown')
  })
})
```

- [ ] **Step 6.2: Run, verify FAIL**

- [ ] **Step 6.3: Implement `drivers/grbl/src/protocol.ts`**

```ts
import { parseStatus } from './parseStatus.ts'
import { alarmMessage } from './alarms.ts'
import { errorMessage } from './errors.ts'
import type { ClassifiedLine } from './types.ts'

export function classify(line: string): ClassifiedLine {
  if (line === 'ok') return { kind: 'ok' }
  if (line.startsWith('error:')) {
    const n = Number(line.slice(6))
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { kind: 'unknown', line }
    return { kind: 'error', code: n, message: errorMessage(n) }
  }
  if (line.startsWith('ALARM:')) {
    const n = Number(line.slice(6))
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { kind: 'unknown', line }
    return { kind: 'alarm', code: n, message: alarmMessage(n) }
  }
  if (line.startsWith('<') && line.endsWith('>')) {
    const data = parseStatus(line)
    if (!data) return { kind: 'unknown', line }
    return { kind: 'status', data }
  }
  if (line.startsWith('[MSG:') && line.endsWith(']')) {
    return { kind: 'feedback', message: line.slice(5, -1) }
  }
  return { kind: 'unknown', line }
}
```

- [ ] **Step 6.4: Verify PASS (8)**

- [ ] **Step 6.5: Commit**

```bash
git add drivers/grbl/src/protocol.ts drivers/grbl/src/protocol.test.ts
git commit -m "feat(driver-grbl): line classifier"
```

---

## Task 7: CommandQueue (TDD)

**Files:** Create `drivers/grbl/src/CommandQueue.ts`, `drivers/grbl/src/CommandQueue.test.ts`

A small promise-based FIFO. `enqueue(line, opts?)` returns a `Promise<void>` that resolves on `ok`, rejects with `Error` (carrying `.code` for GRBL error code) on `error:N`, or rejects with timeout. `cancelAll(reason)` rejects every pending promise. The queue calls a writer callback to actually push bytes; serialization is FIFO with a configurable max in-flight (default 1).

- [ ] **Step 7.1: Test (TDD)**

`drivers/grbl/src/CommandQueue.test.ts`:

```ts
import { expect } from 'chai'
import { CommandQueue } from './CommandQueue.ts'

describe('CommandQueue', () => {
  it('writes a single command and resolves on ok', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async (line) => { writes.push(line) } })
    const p = q.enqueue('G0 X10\n')
    expect(writes).to.deep.equal(['G0 X10\n'])
    q.handleOk()
    await p
  })

  it('rejects with code on error:N', async () => {
    const q = new CommandQueue({ write: async () => {} })
    const p = q.enqueue('badcmd\n')
    q.handleError(9, 'locked')
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.code).to.equal(9)
    expect(rejected.message).to.match(/locked/i)
  })

  it('serializes — second command does not write until first completes', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async (line) => { writes.push(line) } })
    const p1 = q.enqueue('first\n')
    const p2 = q.enqueue('second\n')
    expect(writes).to.deep.equal(['first\n'])
    q.handleOk()
    await p1
    // wait one microtask for the queue to write the next
    await Promise.resolve()
    expect(writes).to.deep.equal(['first\n', 'second\n'])
    q.handleOk()
    await p2
  })

  it('respects maxInFlight > 1 (issues both writes immediately)', async () => {
    const writes: string[] = []
    const q = new CommandQueue({ write: async (line) => { writes.push(line) }, maxInFlight: 2 })
    const p1 = q.enqueue('a\n')
    const p2 = q.enqueue('b\n')
    expect(writes).to.deep.equal(['a\n', 'b\n'])
    q.handleOk(); await p1
    q.handleOk(); await p2
  })

  it('rejects on timeout', async () => {
    const q = new CommandQueue({ write: async () => {} })
    const p = q.enqueue('slow\n', { timeoutMs: 5 })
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
})
```

- [ ] **Step 7.2: Run, verify FAIL**

- [ ] **Step 7.3: Implement `drivers/grbl/src/CommandQueue.ts`**

```ts
export interface CommandQueueOptions {
  write: (line: string) => Promise<void>
  maxInFlight?: number
}

export interface EnqueueOptions {
  timeoutMs?: number
}

interface PendingItem {
  line: string
  resolve: () => void
  reject: (err: Error) => void
  timeoutMs: number | undefined
  timer: NodeJS.Timeout | null
}

export class CommandQueue {
  #write: (line: string) => Promise<void>
  #maxInFlight: number
  #pending: PendingItem[] = []
  #inFlight: PendingItem[] = []

  constructor(opts: CommandQueueOptions) {
    this.#write = opts.write
    this.#maxInFlight = opts.maxInFlight ?? 1
  }

  enqueue(line: string, opts: EnqueueOptions = {}): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const item: PendingItem = {
        line, resolve, reject,
        timeoutMs: opts.timeoutMs,
        timer: null,
      }
      this.#pending.push(item)
      this.#pump()
    })
  }

  handleOk(): void {
    const item = this.#inFlight.shift()
    if (!item) return
    if (item.timer) clearTimeout(item.timer)
    item.resolve()
    this.#pump()
  }

  handleError(code: number, message: string): void {
    const item = this.#inFlight.shift()
    if (!item) return
    if (item.timer) clearTimeout(item.timer)
    const err = Object.assign(new Error(message), { code })
    item.reject(err)
    this.#pump()
  }

  cancelAll(reason: string): void {
    const err = new Error(reason)
    for (const item of this.#inFlight) {
      if (item.timer) clearTimeout(item.timer)
      item.reject(err)
    }
    for (const item of this.#pending) {
      item.reject(err)
    }
    this.#inFlight = []
    this.#pending = []
  }

  #pump(): void {
    while (this.#inFlight.length < this.#maxInFlight && this.#pending.length > 0) {
      const item = this.#pending.shift()!
      this.#inFlight.push(item)
      if (item.timeoutMs !== undefined) {
        item.timer = setTimeout(() => {
          const idx = this.#inFlight.indexOf(item)
          if (idx >= 0) {
            this.#inFlight.splice(idx, 1)
            item.reject(new Error(`Command timed out after ${item.timeoutMs}ms: ${item.line.trim()}`))
            this.#pump()
          }
        }, item.timeoutMs)
      }
      // Fire-and-forget: writer errors propagate via the in-flight item's reject.
      this.#write(item.line).catch(err => {
        const idx = this.#inFlight.indexOf(item)
        if (idx >= 0) {
          this.#inFlight.splice(idx, 1)
          if (item.timer) clearTimeout(item.timer)
          item.reject(err instanceof Error ? err : new Error(String(err)))
          this.#pump()
        }
      })
    }
  }
}
```

- [ ] **Step 7.4: Verify PASS (6)**

- [ ] **Step 7.5: Commit**

```bash
git add drivers/grbl/src/CommandQueue.ts drivers/grbl/src/CommandQueue.test.ts
git commit -m "feat(driver-grbl): internal CommandQueue with timeout + cancelAll"
```

---

## Task 8: Grbl class core + dispatch (TDD)

**Files:** Create `drivers/grbl/src/Grbl.ts`, `drivers/grbl/src/Grbl.test.ts`

This task lands the Grbl class with constructor, the `'data'`-event wiring (lineBuffer → classify → either `CommandQueue` resolution or event emission), `getStatus()`, `home()`, `jog()`, `streamGcode()`, real-time methods (`feedHold`/`cycleStart`/`softReset`), and `pollStatus()`. To keep this manageable as a single TDD task, all methods get tested together.

- [ ] **Step 8.1: Test (TDD)**

`drivers/grbl/src/Grbl.test.ts`:

```ts
import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Grbl } from './Grbl.ts'
import type { Status, AlarmInfo, FeedbackInfo } from './types.ts'

const STATUS_IDLE = '<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n'
const STATUS_RUN = '<Run|MPos:1.0,2.0,3.0|FS:500,12000>\r\n'

describe('Grbl', () => {
  it('emits status events for <...> frames', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const statuses: Status[] = []
    g.on('status', s => statuses.push(s))
    t.inject(Buffer.from(STATUS_IDLE))
    expect(statuses).to.have.length(1)
    expect(statuses[0].state).to.equal('Idle')
  })

  it('emits alarm events for ALARM:N lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const alarms: AlarmInfo[] = []
    g.on('alarm', a => alarms.push(a))
    t.inject(Buffer.from('ALARM:1\r\n'))
    expect(alarms).to.have.length(1)
    expect(alarms[0].code).to.equal(1)
    expect(alarms[0].message).to.match(/hard limit/i)
  })

  it('emits feedback events for [MSG:...] lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const fb: FeedbackInfo[] = []
    g.on('feedback', f => fb.push(f))
    t.inject(Buffer.from('[MSG:Reset to continue]\r\n'))
    expect(fb).to.have.length(1)
    expect(fb[0].message).to.equal('Reset to continue')
  })

  it('home() writes $H and resolves on ok', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.home()
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['$H\n'])
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('jog() writes a $J= line and resolves on ok', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.jog({ x: 10, feed: 500 })
    expect(t.writeLog.map(b => b.toString())[0]).to.match(/^\$J=G91 .*X10.*F500\n$/)
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('streamGcode() sends each line and waits for ok between them', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    async function* lines() { yield 'G1 X1 F100'; yield 'G1 X2'; yield 'G1 X3' }
    const p = g.streamGcode(lines())
    // After first write, only one line should be queued
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(1)
    t.inject(Buffer.from('ok\r\n'))
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(2)
    t.inject(Buffer.from('ok\r\n'))
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(3)
    t.inject(Buffer.from('ok\r\n'))
    await p
  })

  it('feedHold/cycleStart/softReset write single bytes without queueing', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    g.feedHold()
    g.cycleStart()
    await g.softReset()
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['!', '~', '\x18'])
  })

  it('softReset cancels pending commands', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const p = g.home()
    await g.softReset()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/reset/i)
  })

  it('getStatus() requests `?` and resolves with the next status frame', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const promise = g.getStatus()
    // Real-time `?` triggers a status frame
    expect(t.writeLog.map(b => b.toString())).to.deep.equal(['?'])
    t.inject(Buffer.from(STATUS_RUN))
    const status = await promise
    expect(status.state).to.equal('Run')
    expect(status.feed).to.equal(500)
  })

  it('pollStatus(intervalMs) sends `?` periodically and 0 stops polling', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    g.pollStatus(20)
    await new Promise(r => setTimeout(r, 70))
    const writesDuringPolling = t.writeLog.length
    g.pollStatus(0)
    t.clearWriteLog()
    await new Promise(r => setTimeout(r, 50))
    expect(writesDuringPolling).to.be.at.least(2) // at least 2 polls in 70ms with 20ms interval
    expect(t.writeLog).to.have.length(0)
  })

  it('emits parse-error for unrecognized lines', async () => {
    const t = new MockTransport()
    const g = new Grbl({ transport: t })
    await g.open()
    const errors: any[] = []
    g.on('parse-error', e => errors.push(e))
    t.inject(Buffer.from('something weird\r\n'))
    expect(errors).to.have.length(1)
  })
})
```

- [ ] **Step 8.2: Run, verify FAIL**

```bash
npx mocha drivers/grbl/src/Grbl.test.ts
```

- [ ] **Step 8.3: Implement `drivers/grbl/src/Grbl.ts`**

```ts
import { Device, type Transport } from '@serialpilot/driver-kit'
import { LineBuffer } from './lineBuffer.ts'
import { classify } from './protocol.ts'
import { CommandQueue } from './CommandQueue.ts'
import type { Status } from './types.ts'

export interface GrblOptions {
  transport: Transport
  /** Max commands in flight. Default 1. */
  maxInFlight?: number
}

export interface JogParams {
  x?: number
  y?: number
  z?: number
  feed: number
}

export class Grbl extends Device {
  #buffer = new LineBuffer()
  #queue: CommandQueue
  #pollTimer: NodeJS.Timeout | null = null
  #pendingStatusResolvers: ((s: Status) => void)[] = []

  constructor(opts: GrblOptions) {
    super(opts.transport)
    this.#queue = new CommandQueue({
      write: line => this.transport.write(line),
      maxInFlight: opts.maxInFlight ?? 1,
    })
    this.on('data', this.#onData)
  }

  async home(): Promise<void> {
    return this.#queue.enqueue('$H\n')
  }

  async jog(params: JogParams): Promise<void> {
    const axes: string[] = []
    if (params.x !== undefined) axes.push(`X${params.x}`)
    if (params.y !== undefined) axes.push(`Y${params.y}`)
    if (params.z !== undefined) axes.push(`Z${params.z}`)
    return this.#queue.enqueue(`$J=G91 ${axes.join(' ')} F${params.feed}\n`)
  }

  async streamGcode(lines: AsyncIterable<string>): Promise<void> {
    for await (const raw of lines) {
      const line = raw.endsWith('\n') ? raw : raw + '\n'
      await this.#queue.enqueue(line)
    }
  }

  feedHold(): void {
    void this.transport.write('!')
  }

  cycleStart(): void {
    void this.transport.write('~')
  }

  async softReset(): Promise<void> {
    this.#queue.cancelAll('soft reset')
    await this.transport.write('\x18')
  }

  async getStatus(): Promise<Status> {
    return new Promise<Status>((resolve, reject) => {
      this.#pendingStatusResolvers.push(resolve)
      this.transport.write('?').catch(reject)
    })
  }

  pollStatus(intervalMs: number): void {
    if (this.#pollTimer) {
      clearInterval(this.#pollTimer)
      this.#pollTimer = null
    }
    if (intervalMs > 0) {
      this.#pollTimer = setInterval(() => {
        void this.transport.write('?').catch(() => { /* surfaces via 'error' event */ })
      }, intervalMs)
    }
  }

  override async close(): Promise<void> {
    if (this.#pollTimer) { clearInterval(this.#pollTimer); this.#pollTimer = null }
    this.#queue.cancelAll('device closed')
    await super.close()
  }

  #onData = (chunk: Buffer) => {
    const lines = this.#buffer.push(chunk)
    for (const line of lines) {
      const c = classify(line)
      switch (c.kind) {
        case 'ok':
          this.#queue.handleOk(); break
        case 'error':
          this.#queue.handleError(c.code, c.message)
          this.emit('command-error', { code: c.code, message: c.message })
          break
        case 'status': {
          this.emit('status', c.data)
          while (this.#pendingStatusResolvers.length > 0) {
            const r = this.#pendingStatusResolvers.shift()!
            r(c.data)
          }
          break
        }
        case 'alarm':
          this.emit('alarm', { code: c.code, message: c.message }); break
        case 'feedback':
          this.emit('feedback', { message: c.message }); break
        case 'unknown':
          this.emit('parse-error', { reason: 'unknown line', line: c.line }); break
      }
    }
  }
}
```

- [ ] **Step 8.4: Verify PASS (10)**

```bash
npx mocha drivers/grbl/src/Grbl.test.ts
```

If a test fails because of timing (e.g. the `streamGcode` test or `pollStatus` test), the failure is real — fix the source, don't widen the timing tolerances unless they're clearly too tight (e.g. 5ms might be flaky in CI; 20ms is safer if needed).

- [ ] **Step 8.5: Commit**

```bash
git add drivers/grbl/src/Grbl.ts drivers/grbl/src/Grbl.test.ts
git commit -m "feat(driver-grbl): Grbl class with home/jog/streamGcode/realtime/pollStatus"
```

---

## Task 9: Wire public exports

**File:** Modify `drivers/grbl/src/index.ts`

- [ ] **Step 9.1: Replace `drivers/grbl/src/index.ts`**

```ts
export { Grbl } from './Grbl.ts'
export type { GrblOptions, JogParams } from './Grbl.ts'
export { classify as classifyLine } from './protocol.ts'
export { parseStatus } from './parseStatus.ts'
export { alarmMessage } from './alarms.ts'
export { errorMessage } from './errors.ts'
export type {
  Status,
  GrblState,
  Vec3,
  AlarmInfo,
  ErrorInfo,
  FeedbackInfo,
  ClassifiedLine,
  ParseError,
} from './types.ts'
```

- [ ] **Step 9.2: Typecheck + smoke-test**

```bash
cd drivers/grbl && npx tsc --noEmit && cd ../..
node --import tsx --eval "import('./drivers/grbl/src/index.ts').then(m => console.log(Object.keys(m).sort()))"
```
Expected: `[ 'Grbl', 'alarmMessage', 'classifyLine', 'errorMessage', 'parseStatus' ]` (type-only erased).

- [ ] **Step 9.3: Commit**

```bash
git add drivers/grbl/src/index.ts
git commit -m "feat(driver-grbl): wire public exports"
```

---

## Task 10: Whole-repo verification

- [ ] **Step 10.1: Lint**

```bash
npm run lint
```
If errors: run `npm run format` for auto-fixable; investigate remaining manually. Same authority as Phase 1.

- [ ] **Step 10.2: Typecheck**

```bash
npm run typecheck
```
Must succeed across all 3 workspaces (driver-kit, driver-gps, driver-grbl).

- [ ] **Step 10.3: Build**

```bash
npm run build
ls drivers/grbl/dist | head -20
```
Expected: `Grbl.js`, `Grbl.d.ts`, `index.js`, `index.d.ts`, plus all the others. No `*.test.js`.

- [ ] **Step 10.4: Test with coverage**

```bash
npm test
```
Expected: all driver-grbl tests pass plus the 73 from Phases 0/1. Aim for ≥ 90% line coverage on every `drivers/grbl/src/*.ts`.

- [ ] **Step 10.5: Fix any regressions**

If a Phase 0/1 test breaks, that's a regression — fix the underlying cause, not the test.

- [ ] **Step 10.6: Commit any fixups**

```bash
git add -A   # (acceptable here ONLY if all unstaged changes are yours; verify with git status first — root README must remain unstaged)
# OR explicit paths:
git add <files>
git commit -m "fix: address phase 2 verification issues"
```

If 10.5 was a no-op, skip this step.

---

## Task 11: Changeset for driver-grbl@0.1.0

- [ ] **Step 11.1: Create `.changeset/driver-grbl-0-1-0.md`**

```markdown
---
'@serialpilot/driver-grbl': minor
---

Initial release. GRBL 1.1 CNC controller driver — typed status frame decoding (`<state|MPos:..|FS:..|...>`), alarm/error code maps with human-readable messages, feedback message events, internal CommandQueue with timeout + cancelAll, public API for home/jog/streamGcode/feedHold/cycleStart/softReset/getStatus, optional pollStatus helper. Mock-tested against MockTransport.
```

- [ ] **Step 11.2: Commit**

```bash
git add .changeset/driver-grbl-0-1-0.md
git commit -m "chore: changeset for driver-grbl 0.1.0"
```

---

## Task 12: Final sanity log

- [ ] **Step 12.1: Confirm green**

```bash
git status
git log --oneline | head -20
npm run lint && npm run typecheck && npm run build && npm test
```
All four scripts must pass. Working tree clean except the pre-existing root README.

- [ ] **Step 12.2: Phase 2 done.**

---

## Self-review (run by the planner before handoff)

**Spec coverage check (§4.2):**
- `class Grbl extends Device` with `home()`, `jog()`, `streamGcode()`, `feedHold()`, `cycleStart()`, `softReset()`, `getStatus()` → Task 8 ✓
- Internal command-queue for ok/error responses → Task 7 ✓
- `parser-readline` equivalent for CRLF lines → Task 3 (LineBuffer) ✓
- `protocol.ts` decodes status reports → Task 5 (parseStatus); composed in Task 6 (classify) ✓
- Alarm codes (ALARM:N → enum + human message) → Task 4 ✓
- Events: `'status'`, `'alarm'`, `'error'`, `'feedback'` → Task 8 ✓
- Polling: opt-in `pollStatus(intervalMs)` → Task 8 ✓

**Placeholder scan:** none. Two adaptation points are explicit:
- Test 9.4 timing tolerances (5ms) may be flaky; widen to 20ms if needed.
- `error` event vs `command-error` event: Device's inherited `'error'` is for transport errors; we use `'command-error'` for GRBL `error:N` to avoid colliding semantics. (Spec lists `'error'` ambiguously; this disambiguation is intentional.) The Grbl test covers the spec's intent.

**Type consistency:**
- `Status`, `GrblState`, `Vec3`, `AlarmInfo`, `ErrorInfo`, `FeedbackInfo`, `ClassifiedLine` defined in Task 2 (`types.ts`); used identically across Tasks 5-9 ✓
- `LineBuffer.push(Buffer): string[]` — same as driver-gps; used in Task 8 ✓
- `CommandQueue.enqueue(line)` returns `Promise<void>`; resolved via `handleOk`, rejected via `handleError(code, message)` or timeout/cancelAll. Used identically in Task 8 ✓
- `classify(line)` returns `ClassifiedLine` discriminated union; pattern-matched in Task 8's `#onData` ✓
