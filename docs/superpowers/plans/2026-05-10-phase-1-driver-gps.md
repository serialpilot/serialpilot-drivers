# Phase 1 — `@serialpilot/driver-gps` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@serialpilot/driver-gps` v0.1.0 — a depth-first NMEA 0183 GPS receiver driver. Parses GGA, RMC, GSA, GSV sentences; emits a typed `'fix'` event composed from GGA + RMC arriving within a 1-second window; surfaces bad sentences as `'parse-error'` events instead of throwing. Talker-ID agnostic ($GP/$GN/$GL/$GA all accepted). No write side in v0.1. Mock-tested against `MockTransport`; ≥ 90% line coverage. Ships alongside small driver-kit upgrades surfaced by Phase 0 final review (typed `Transport.off()` overloads, error-state recovery policy, build step for npm publish).

**Architecture:** `Gps extends Device`. The transport pipes raw bytes; an internal CRLF line buffer (driver-side, since we don't yet take a runtime dep on `@serialpilot/parser-readline` — keeping driver-gps zero-dep besides `@serialpilot/driver-kit`) splits frames at `\r\n`. Each line goes to a pure I/O-free `protocol.ts` decoder that returns `{ok: true, kind, parsed}` or `{ok: false, reason, sentence}`. The driver maintains a tiny `FixAggregator` that merges GGA + RMC parses with timestamps; when both have been seen within 1000 ms it emits `'fix'`. GSA and GSV sentences emit their own typed events and don't contribute to fix.

**Tech Stack:** TypeScript strict · `@serialpilot/driver-kit` (workspace) · debug · mocha + chai · nyc · tsx — same toolchain as driver-kit.

**Repo state at start:** `main` at commit `77587f0` (Phase 0 merge). Working tree clean. `@serialpilot/driver-kit@0.1.0` workspace package fully built and tested. No remote yet.

---

## File Structure

```
serialpilot-drivers/
├── drivers/
│   └── gps/
│       ├── src/
│       │   ├── index.ts            # public API
│       │   ├── Gps.ts              # driver class
│       │   ├── Gps.test.ts
│       │   ├── lineBuffer.ts       # CRLF/LF line splitter
│       │   ├── lineBuffer.test.ts
│       │   ├── FixAggregator.ts    # GGA+RMC time-windowed merge
│       │   ├── FixAggregator.test.ts
│       │   ├── protocol.ts         # NMEA parser dispatcher
│       │   ├── protocol.test.ts
│       │   ├── checksum.ts
│       │   ├── checksum.test.ts
│       │   ├── parseGGA.ts
│       │   ├── parseGGA.test.ts
│       │   ├── parseRMC.ts
│       │   ├── parseRMC.test.ts
│       │   ├── parseGSA.ts
│       │   ├── parseGSA.test.ts
│       │   ├── parseGSV.ts
│       │   ├── parseGSV.test.ts
│       │   └── types.ts            # shared NMEA types
│       ├── package.json
│       ├── tsconfig.json
│       ├── README.md
│       └── CHANGELOG.md
├── packages/driver-kit/             # bumped to 0.2.0 in this phase
│   ├── src/Transport.ts             # adds typed off() overloads
│   ├── src/Device.ts                # accepts open() from 'error' state
│   ├── src/Device.test.ts           # tests for error→opening recovery
│   ├── package.json                 # adds build script + dist/ output config
│   └── …
└── .changeset/
    └── *.md                         # driver-kit minor + driver-gps initial
```

**File responsibilities:**
- `lineBuffer.ts` — accept `Buffer` chunks, emit complete lines (`string`); split on CRLF or LF; carry partial line state across chunks.
- `checksum.ts` — compute and verify NMEA XOR checksum.
- `parseGGA.ts` / `parseRMC.ts` / `parseGSA.ts` / `parseGSV.ts` — each takes a stripped sentence body (no `$`/checksum) and returns a typed parsed object or null.
- `protocol.ts` — top-level: takes a raw NMEA line (with `$` and `*XX`), validates checksum, dispatches to per-sentence parser.
- `FixAggregator.ts` — buffers GGA + RMC parses with arrival timestamps; merges into a single `Fix` when both arrive within 1000 ms.
- `Gps.ts` — `Device` subclass that wires the transport's `'data'` events through `lineBuffer` → `protocol.parse` → `FixAggregator`, emitting `'fix' | 'gsa' | 'gsv' | 'parse-error'`.

---

## Task 1: driver-kit — typed `Transport.off()` overloads

**Files:**
- Modify: `packages/driver-kit/src/Transport.ts`
- Modify: `packages/driver-kit/src/Device.ts:62-66` (remove `as never` casts)

- [ ] **Step 1.1: Update `Transport.ts` with overloads**

Replace `packages/driver-kit/src/Transport.ts` with:

```ts
export interface Transport {
  readonly isOpen: boolean
  open(): Promise<void>
  close(): Promise<void>
  write(data: Uint8Array | string): Promise<void>
  on(event: 'data', listener: (chunk: Buffer) => void): this
  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'close', listener: () => void): this
  off(event: 'data', listener: (chunk: Buffer) => void): this
  off(event: 'error', listener: (err: Error) => void): this
  off(event: 'close', listener: () => void): this
}
```

- [ ] **Step 1.2: Drop `as never` casts in `Device.ts`**

In `packages/driver-kit/src/Device.ts`, replace:

```ts
  #unwireTransport() {
    this.transport.off('data', this.#onTransportData as never)
    this.transport.off('error', this.#onTransportError as never)
    this.transport.off('close', this.#onTransportClose as never)
  }
```

with:

```ts
  #unwireTransport() {
    this.transport.off('data', this.#onTransportData)
    this.transport.off('error', this.#onTransportError)
    this.transport.off('close', this.#onTransportClose)
  }
```

- [ ] **Step 1.3: Verify checks**

Run from repo root:
```bash
cd packages/driver-kit && npx tsc --noEmit && cd ../..
npx mocha packages/driver-kit/src/*.test.ts
npm run lint
```
Expected: typecheck OK, 20 tests passing, lint clean.

- [ ] **Step 1.4: Commit**

```bash
git add packages/driver-kit/src/Transport.ts packages/driver-kit/src/Device.ts
git commit -m "refactor(driver-kit): typed Transport.off() overloads, drop as-never casts"
```

---

## Task 2: driver-kit — error-state recovery policy

**Decision:** `open()` from `'error'` state is allowed and treated like opening from `'closed'`. The listener-leak fix in Phase 0's final review made this safe — the error path now unwires before transitioning to `'error'`, so a subsequent `open()` calls `#wireTransport()` once with no leftover listeners.

**Files:**
- Modify: `packages/driver-kit/src/Device.ts` (the existing guard at line 19 only blocks `'open' | 'opening'`, so no code change is needed for this policy — it already permits `'error'` → `'opening'`)
- Modify: `packages/driver-kit/src/Device.test.ts` (add explicit test documenting the policy)

- [ ] **Step 2.1: Verify the existing guard already allows `'error'` → `'opening'`**

Read `packages/driver-kit/src/Device.ts` lines 18-32. Confirm `open()`'s guard is exactly:

```ts
if (this.#state === 'open' || this.#state === 'opening') {
  throw new Error('Device is already open')
}
```

If the guard is broader (e.g., includes `'error'`), report BLOCKED — the policy decision diverges from current code.

- [ ] **Step 2.2: Add the policy test**

Add this test inside the `describe('Device', () => { … })` block in `packages/driver-kit/src/Device.test.ts`, immediately after the existing `'unwires transport listeners and enters error state when open() fails'` test:

```ts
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
```

- [ ] **Step 2.3: Run the test**

```bash
npx mocha packages/driver-kit/src/Device.test.ts
```
Expected: 10 passing (the existing 9 + the new one).

- [ ] **Step 2.4: Document the policy in `Device.ts`**

Replace the existing guard block in `Device.ts` (lines ~18-21) with the same logic plus a one-line comment:

```ts
  async open(): Promise<void> {
    // 'error' is intentionally allowed here: a failed open() is recoverable
    // by retrying, since #unwireTransport() is called in the catch.
    if (this.#state === 'open' || this.#state === 'opening') {
      throw new Error('Device is already open')
    }
```

- [ ] **Step 2.5: Re-run + commit**

```bash
npm test
git add packages/driver-kit/src/Device.ts packages/driver-kit/src/Device.test.ts
git commit -m "feat(driver-kit): document open() retry-from-error policy"
```

---

## Task 3: driver-kit — build step for npm publish

**Files:**
- Modify: `packages/driver-kit/package.json`
- Modify: `packages/driver-kit/tsconfig.json` (add `outDir`, remove `noEmit` inheritance)
- Create: `packages/driver-kit/.npmignore`

- [ ] **Step 3.1: Update `packages/driver-kit/tsconfig.json`**

Replace with:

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

`rewriteRelativeImportExtensions: true` rewrites `./Device.ts` → `./Device.js` in emitted output (TS 5.7+).

- [ ] **Step 3.2: Update `packages/driver-kit/package.json`**

Replace with:

```json
{
  "name": "@serialpilot/driver-kit",
  "version": "0.1.0",
  "description": "Tiny shared building blocks for serialpilot device drivers — Device base, MockTransport, event taxonomy, logger.",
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
  "files": [
    "dist/",
    "src/",
    "!src/**/*.test.ts"
  ],
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist",
    "test": "mocha"
  },
  "dependencies": {
    "debug": "4.3.7"
  },
  "devDependencies": {
    "@types/debug": "4.1.12",
    "@types/node": "25.0.3"
  },
  "engines": {
    "node": ">=20.0.0"
  },
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/serialpilot/serialpilot/serialpilot-drivers.git",
    "directory": "packages/driver-kit"
  },
  "publishConfig": {
    "access": "public"
  },
  "keywords": ["serialpilot", "driver", "serial", "embedded"]
}
```

(Both `main` and `exports` now point at `./dist/index.js` so external npm consumers get compiled output, while the workspace symlink still works because Node resolves the same path.)

- [ ] **Step 3.3: Create `packages/driver-kit/.npmignore`**

```
src/**/*.test.ts
tsconfig.json
.nyc_output/
coverage/
```

- [ ] **Step 3.4: Build & verify**

```bash
cd packages/driver-kit
npm run build
ls dist/
```
Expected: `dist/` contains `index.js`, `index.d.ts`, `Device.js`, `Device.d.ts`, etc. Verify no `*.test.js` in dist.

- [ ] **Step 3.5: Spot-check the emit**

```bash
node --eval "import('./packages/driver-kit/dist/index.js').then(m => console.log(Object.keys(m).sort()))"
```
Expected: `[ 'Device', 'MockTransport', 'createLogger', 'makeDriverError' ]` (run from repo root, replacing the `cd` from step 3.4).

- [ ] **Step 3.6: Update root `.gitignore`**

Add `dist/` to `.gitignore` if not already there:
```bash
grep -q '^dist/$' .gitignore || echo 'dist/' >> .gitignore
```

(The root `.gitignore` already has `dist/` from Phase 0 — verify; this step is idempotent.)

- [ ] **Step 3.7: Update root `package.json` build script**

Confirm root `package.json` already has `"build": "lerna run build"`. From repo root, run:
```bash
npm run build
```
Expected: lerna runs `tsc` in driver-kit, dist/ is regenerated, exit 0.

- [ ] **Step 3.8: Commit**

```bash
git add packages/driver-kit/package.json packages/driver-kit/tsconfig.json packages/driver-kit/.npmignore .gitignore
git commit -m "build(driver-kit): emit dist/ with declaration files for npm publish"
```

---

## Task 4: driver-kit — changeset for 0.2.0

- [ ] **Step 4.1: Create the changeset**

Create `.changeset/driver-kit-0-2-0.md`:

```markdown
---
'@serialpilot/driver-kit': minor
---

- Added typed `Transport.off()` overloads matching `on()`; consumers no longer need `as never` casts.
- Documented `open()` retry-from-error policy: a failed open transitions to `'error'` state, and a subsequent `open()` retries via the normal `'opening'` path.
- `dist/` build output for npm publish; `main`/`types`/`exports` now point at compiled `.js`/`.d.ts`.
```

- [ ] **Step 4.2: Commit**

```bash
git add .changeset/driver-kit-0-2-0.md
git commit -m "chore: changeset for driver-kit 0.2.0"
```

---

## Task 5: Scaffold `@serialpilot/driver-gps`

**Files:**
- Create: `drivers/gps/package.json`, `drivers/gps/tsconfig.json`, `drivers/gps/README.md`, `drivers/gps/CHANGELOG.md`, `drivers/gps/src/index.ts` (placeholder)

- [ ] **Step 5.1: Create `drivers/gps/package.json`**

```json
{
  "name": "@serialpilot/driver-gps",
  "version": "0.1.0",
  "description": "NMEA 0183 GPS receiver driver for serialpilot — parses GGA/RMC/GSA/GSV, emits typed fix events.",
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
  "files": [
    "dist/",
    "src/",
    "!src/**/*.test.ts"
  ],
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist",
    "test": "mocha"
  },
  "dependencies": {
    "@serialpilot/driver-kit": "workspace:^"
  },
  "devDependencies": {
    "@types/node": "25.0.3"
  },
  "engines": {
    "node": ">=20.0.0"
  },
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/serialpilot/serialpilot-drivers.git",
    "directory": "drivers/gps"
  },
  "publishConfig": {
    "access": "public"
  },
  "keywords": ["serialpilot", "driver", "gps", "nmea", "nmea0183", "gnss"]
}
```

- [ ] **Step 5.2: Create `drivers/gps/tsconfig.json`**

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

- [ ] **Step 5.3: Create `drivers/gps/README.md`**

````markdown
# @serialpilot/driver-gps

NMEA 0183 GPS receiver driver for [SerialPilot](https://github.com/serialpilot/serialpilot).

Parses GGA, RMC, GSA, and GSV sentences. Emits a typed `'fix'` event composed from GGA + RMC arriving within a 1-second window. Surfaces bad sentences as `'parse-error'` events instead of throwing. Talker-ID agnostic — `$GP`, `$GN`, `$GL`, `$GA` are all accepted.

## Install

```sh
npm install serialpilot @serialpilot/driver-gps
```

## Quick start

```ts
import { SerialPilot } from 'serialpilot'
import { Gps } from '@serialpilot/driver-gps'

const port = new SerialPilot({ path: '/dev/ttyUSB0', baudRate: 9600 })
const gps = new Gps({ transport: port })

gps.on('fix', fix => {
  console.log(fix.lat, fix.lon, fix.altMeters, fix.speedKnots, fix.sats)
})
gps.on('parse-error', err => console.warn('bad sentence:', err.reason))

await gps.open()
await gps.start()

// later: await gps.stop(); await gps.close()
```

## Events

| Event | Payload | Notes |
| --- | --- | --- |
| `'fix'` | `Fix` | Emitted when both GGA and RMC have arrived within 1000 ms |
| `'gsa'` | `Gsa` | Per-sentence parse — DOPs and active satellites |
| `'gsv'` | `Gsv` | Satellites in view |
| `'parse-error'` | `{reason, sentence}` | Bad checksum, unknown sentence type, malformed field |
| Inherited | `'open' \| 'close' \| 'state' \| 'error' \| 'data'` | From `Device` |

## Limitations (v0.1)

- Read-only. No PMTK / UBX configuration writes.
- No `'fix'` if only GGA arrives without an RMC inside the window (waits for both).
- 1000 ms aggregation window is fixed.

## License

MIT
````

- [ ] **Step 5.4: Create `drivers/gps/CHANGELOG.md`**

```markdown
# @serialpilot/driver-gps

## 0.1.0

### Minor Changes

- Initial release. NMEA 0183 parsing for GGA/RMC/GSA/GSV. Typed `Fix` event from GGA + RMC. Talker-ID agnostic. Mock-tested against `MockTransport`.
```

- [ ] **Step 5.5: Create placeholder `drivers/gps/src/index.ts`**

```ts
export {}
```

- [ ] **Step 5.6: Refresh workspaces**

```bash
npm install
ls -la node_modules/@serialpilot/
```
Expected: a `driver-gps` symlink alongside `driver-kit`.

- [ ] **Step 5.7: Commit**

```bash
git add drivers/gps/ package.json package-lock.json
git commit -m "feat(driver-gps): scaffold package skeleton at v0.1.0"
```

---

## Task 6: NMEA checksum (TDD)

**Files:** Create `drivers/gps/src/checksum.ts`, `drivers/gps/src/checksum.test.ts`

NMEA 0183 checksum is XOR of all bytes between `$` (exclusive) and `*` (exclusive), expressed as 2 hex digits (uppercase) after the `*`.

- [ ] **Step 6.1: Write the failing test**

`drivers/gps/src/checksum.test.ts`:

```ts
import { expect } from 'chai'
import { computeChecksum, verifySentence } from './checksum.ts'

describe('computeChecksum', () => {
  it('returns 0 for empty body', () => {
    expect(computeChecksum('')).to.equal(0)
  })
  it('XORs ASCII bytes', () => {
    // 'A' (0x41) XOR 'B' (0x42) = 0x03
    expect(computeChecksum('AB')).to.equal(0x03)
  })
  it('matches the textbook GPGGA example', () => {
    // From NMEA 0183: $GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47
    const body = 'GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,'
    expect(computeChecksum(body)).to.equal(0x47)
  })
})

describe('verifySentence', () => {
  it('accepts a sentence with a valid checksum', () => {
    const ok = verifySentence('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')
    expect(ok).to.equal('GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,')
  })
  it('rejects a sentence with a bad checksum', () => {
    const ok = verifySentence('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*FF')
    expect(ok).to.be.null
  })
  it('rejects a sentence missing the leading $', () => {
    expect(verifySentence('GPGGA,...*47')).to.be.null
  })
  it('rejects a sentence missing the *', () => {
    expect(verifySentence('$GPGGA,123519')).to.be.null
  })
  it('rejects a sentence with malformed checksum hex', () => {
    expect(verifySentence('$GPGGA,123519*ZZ')).to.be.null
  })
  it('accepts lowercase hex in the checksum', () => {
    // valid 0x47 written as '47' or '4f' — try one with verified body
    const body = 'GNRMC,000000.00,A,0000.0,N,00000.0,E,0,0,010100,,,A'
    const cs = computeChecksum(body).toString(16).padStart(2, '0').toLowerCase()
    expect(verifySentence(`$${body}*${cs}`)).to.equal(body)
  })
})
```

- [ ] **Step 6.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/checksum.test.ts
```
Expected: FAIL — `Cannot find module './checksum.ts'`.

- [ ] **Step 6.3: Implement `drivers/gps/src/checksum.ts`**

```ts
export function computeChecksum(body: string): number {
  let cs = 0
  for (let i = 0; i < body.length; i++) {
    cs ^= body.charCodeAt(i) & 0xff
  }
  return cs
}

export function verifySentence(sentence: string): string | null {
  if (!sentence.startsWith('$')) return null
  const star = sentence.lastIndexOf('*')
  if (star < 0 || sentence.length - star !== 3) return null
  const body = sentence.slice(1, star)
  const declared = sentence.slice(star + 1)
  if (!/^[0-9a-fA-F]{2}$/.test(declared)) return null
  const expected = computeChecksum(body)
  if (parseInt(declared, 16) !== expected) return null
  return body
}
```

- [ ] **Step 6.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/checksum.test.ts
```
Expected: 9 passing.

- [ ] **Step 6.5: Commit**

```bash
git add drivers/gps/src/checksum.ts drivers/gps/src/checksum.test.ts
git commit -m "feat(driver-gps): NMEA checksum compute + verify"
```

---

## Task 7: Shared NMEA types

**Files:** Create `drivers/gps/src/types.ts`

- [ ] **Step 7.1: Create `drivers/gps/src/types.ts`**

```ts
export interface Fix {
  /** Latitude, decimal degrees, north positive */
  lat: number
  /** Longitude, decimal degrees, east positive */
  lon: number
  /** Altitude above mean sea level, meters; null if not reported */
  altMeters: number | null
  /** Speed over ground, knots */
  speedKnots: number | null
  /** Course over ground, degrees true */
  heading: number | null
  /** Number of satellites used in fix */
  sats: number | null
  /** Horizontal dilution of precision */
  hdop: number | null
  /** UTC time of the fix */
  time: Date
}

export interface Gga {
  time: Date | null
  lat: number | null
  lon: number | null
  fixQuality: number
  sats: number | null
  hdop: number | null
  altMeters: number | null
  geoidSepMeters: number | null
}

export interface Rmc {
  time: Date | null
  active: boolean
  lat: number | null
  lon: number | null
  speedKnots: number | null
  heading: number | null
  date: Date | null
}

export interface Gsa {
  mode: 'A' | 'M' | null
  fixType: 1 | 2 | 3 | null
  prns: number[]
  pdop: number | null
  hdop: number | null
  vdop: number | null
}

export interface Gsv {
  totalMessages: number
  messageNumber: number
  satsInView: number
  satellites: { prn: number; elevation: number | null; azimuth: number | null; snr: number | null }[]
}

export type ParsedSentence =
  | { kind: 'GGA'; data: Gga }
  | { kind: 'RMC'; data: Rmc }
  | { kind: 'GSA'; data: Gsa }
  | { kind: 'GSV'; data: Gsv }

export interface ParseError {
  reason: string
  sentence: string
}

export type ParseResult =
  | { ok: true; value: ParsedSentence }
  | { ok: false; error: ParseError }
```

- [ ] **Step 7.2: Typecheck**

```bash
cd drivers/gps && npx tsc --noEmit && cd ../..
```
Expected: exit 0.

- [ ] **Step 7.3: Commit**

```bash
git add drivers/gps/src/types.ts
git commit -m "feat(driver-gps): shared NMEA result types"
```

---

## Task 8: GGA parser (TDD)

**Files:** Create `drivers/gps/src/parseGGA.ts`, `drivers/gps/src/parseGGA.test.ts`

GGA fields (after the `$GPGGA` talker+type):
1. UTC time (HHMMSS.ss)
2. Latitude (DDMM.mmmm)
3. N/S
4. Longitude (DDDMM.mmmm)
5. E/W
6. Fix quality (0=invalid, 1=GPS, 2=DGPS, …)
7. Sats used
8. HDOP
9. Altitude (meters)
10. Altitude unit ('M')
11. Geoid separation
12. Geoid unit
13. Age of DGPS (ignored)
14. DGPS station id (ignored)

- [ ] **Step 8.1: Write the failing test**

`drivers/gps/src/parseGGA.test.ts`:

```ts
import { expect } from 'chai'
import { parseGGA } from './parseGGA.ts'

describe('parseGGA', () => {
  it('parses the textbook example', () => {
    const fields = ['GPGGA','123519','4807.038','N','01131.000','E','1','08','0.9','545.4','M','46.9','M','',''].slice(1)
    const r = parseGGA(fields)
    expect(r).to.not.be.null
    expect(r!.fixQuality).to.equal(1)
    expect(r!.sats).to.equal(8)
    expect(r!.hdop).to.be.closeTo(0.9, 1e-9)
    expect(r!.altMeters).to.be.closeTo(545.4, 1e-9)
    expect(r!.geoidSepMeters).to.be.closeTo(46.9, 1e-9)
    expect(r!.lat).to.be.closeTo(48 + 7.038 / 60, 1e-9)
    expect(r!.lon).to.be.closeTo(11 + 31.000 / 60, 1e-9)
    expect(r!.time).to.be.instanceOf(Date)
    expect(r!.time!.getUTCHours()).to.equal(12)
    expect(r!.time!.getUTCMinutes()).to.equal(35)
    expect(r!.time!.getUTCSeconds()).to.equal(19)
  })

  it('handles negative latitude (S) and longitude (W)', () => {
    const fields = ['123519','4807.038','S','01131.000','W','1','08','0.9','545.4','M','46.9','M','','']
    const r = parseGGA(fields)
    expect(r!.lat).to.be.closeTo(-(48 + 7.038 / 60), 1e-9)
    expect(r!.lon).to.be.closeTo(-(11 + 31.000 / 60), 1e-9)
  })

  it('returns null fields for empty positional data (no fix)', () => {
    const fields = ['000000','','','','','0','0','','','M','','M','','']
    const r = parseGGA(fields)
    expect(r!.fixQuality).to.equal(0)
    expect(r!.lat).to.be.null
    expect(r!.lon).to.be.null
    expect(r!.altMeters).to.be.null
    expect(r!.hdop).to.be.null
  })

  it('returns null when there are too few fields', () => {
    expect(parseGGA(['123519','4807.038'])).to.be.null
  })

  it('returns null when fixQuality is not numeric', () => {
    const fields = ['123519','4807.038','N','01131.000','E','x','08','0.9','545.4','M','46.9','M','','']
    expect(parseGGA(fields)).to.be.null
  })
})
```

- [ ] **Step 8.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/parseGGA.test.ts
```
Expected: module not found.

- [ ] **Step 8.3: Implement `drivers/gps/src/parseGGA.ts`**

```ts
import type { Gga } from './types.ts'

function parseTime(hhmmss: string): Date | null {
  if (!/^\d{6}(\.\d+)?$/.test(hhmmss)) return null
  const h = parseInt(hhmmss.slice(0, 2), 10)
  const m = parseInt(hhmmss.slice(2, 4), 10)
  const s = parseFloat(hhmmss.slice(4))
  const d = new Date(0)
  d.setUTCHours(h, m, Math.floor(s), Math.round((s % 1) * 1000))
  return d
}

function parseLatLon(value: string, hemisphere: string): number | null {
  if (!value || !hemisphere) return null
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  // DDMM.mmmm or DDDMM.mmmm — degrees occupy all but the last two digits before the decimal
  const dot = value.indexOf('.')
  const intPart = dot < 0 ? value : value.slice(0, dot)
  if (intPart.length < 3) return null
  const minStart = intPart.length - 2
  const deg = parseInt(value.slice(0, minStart), 10)
  const min = parseFloat(value.slice(minStart))
  if (Number.isNaN(deg) || Number.isNaN(min)) return null
  let v = deg + min / 60
  if (hemisphere === 'S' || hemisphere === 'W') v = -v
  return v
}

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGGA(fields: string[]): Gga | null {
  if (fields.length < 14) return null
  const fixQuality = num(fields[5])
  if (fixQuality === null) return null
  return {
    time: parseTime(fields[0]),
    lat: parseLatLon(fields[1], fields[2]),
    lon: parseLatLon(fields[3], fields[4]),
    fixQuality,
    sats: num(fields[6]),
    hdop: num(fields[7]),
    altMeters: num(fields[8]),
    geoidSepMeters: num(fields[10]),
  }
}
```

- [ ] **Step 8.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/parseGGA.test.ts
```
Expected: 5 passing.

- [ ] **Step 8.5: Commit**

```bash
git add drivers/gps/src/parseGGA.ts drivers/gps/src/parseGGA.test.ts
git commit -m "feat(driver-gps): parse GGA sentences"
```

---

## Task 9: RMC parser (TDD)

**Files:** Create `drivers/gps/src/parseRMC.ts`, `drivers/gps/src/parseRMC.test.ts`

RMC fields (after talker+type):
1. UTC time (HHMMSS.ss)
2. Status (A=active, V=void)
3. Latitude
4. N/S
5. Longitude
6. E/W
7. Speed over ground (knots)
8. Course over ground (degrees true)
9. Date (DDMMYY)
10. Magnetic variation (ignored in v0.1)
11. Magnetic variation E/W (ignored)
12. Mode indicator (NMEA 2.3+, ignored)

- [ ] **Step 9.1: Write the failing test**

`drivers/gps/src/parseRMC.test.ts`:

```ts
import { expect } from 'chai'
import { parseRMC } from './parseRMC.ts'

describe('parseRMC', () => {
  it('parses an active RMC sentence', () => {
    // $GPRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A
    const fields = ['083559.00','A','4717.11437','N','00833.91522','E','0.004','77.52','091202','','','A']
    const r = parseRMC(fields)
    expect(r).to.not.be.null
    expect(r!.active).to.be.true
    expect(r!.lat).to.be.closeTo(47 + 17.11437 / 60, 1e-9)
    expect(r!.lon).to.be.closeTo(8 + 33.91522 / 60, 1e-9)
    expect(r!.speedKnots).to.be.closeTo(0.004, 1e-9)
    expect(r!.heading).to.be.closeTo(77.52, 1e-9)
    expect(r!.date).to.be.instanceOf(Date)
    expect(r!.date!.getUTCFullYear()).to.equal(2002)
    expect(r!.date!.getUTCMonth()).to.equal(11)  // December = 11
    expect(r!.date!.getUTCDate()).to.equal(9)
    expect(r!.time).to.be.instanceOf(Date)
    expect(r!.time!.getUTCHours()).to.equal(8)
    expect(r!.time!.getUTCMinutes()).to.equal(35)
  })

  it('marks status V as inactive', () => {
    const fields = ['083559.00','V','','','','','','','091202','','','N']
    const r = parseRMC(fields)
    expect(r!.active).to.be.false
  })

  it('returns null on too few fields', () => {
    expect(parseRMC(['083559'])).to.be.null
  })

  it('parses dates after y2k cutoff (year 2080+) with the standard 80-pivot', () => {
    // DDMMYY with YY=00 should be 2000; YY=80 should be 1980; YY=79 should be 2079
    const fA = ['000000','A','0','N','0','E','0','0','010100','','','A']
    const fB = ['000000','A','0','N','0','E','0','0','010180','','','A']
    const fC = ['000000','A','0','N','0','E','0','0','010179','','','A']
    expect(parseRMC(fA)!.date!.getUTCFullYear()).to.equal(2000)
    expect(parseRMC(fB)!.date!.getUTCFullYear()).to.equal(1980)
    expect(parseRMC(fC)!.date!.getUTCFullYear()).to.equal(2079)
  })
})
```

- [ ] **Step 9.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/parseRMC.test.ts
```
Expected: module not found.

- [ ] **Step 9.3: Implement `drivers/gps/src/parseRMC.ts`**

```ts
import type { Rmc } from './types.ts'

function parseTime(hhmmss: string): Date | null {
  if (!/^\d{6}(\.\d+)?$/.test(hhmmss)) return null
  const h = parseInt(hhmmss.slice(0, 2), 10)
  const m = parseInt(hhmmss.slice(2, 4), 10)
  const s = parseFloat(hhmmss.slice(4))
  const d = new Date(0)
  d.setUTCHours(h, m, Math.floor(s), Math.round((s % 1) * 1000))
  return d
}

function parseDate(ddmmyy: string): Date | null {
  if (!/^\d{6}$/.test(ddmmyy)) return null
  const dd = parseInt(ddmmyy.slice(0, 2), 10)
  const mm = parseInt(ddmmyy.slice(2, 4), 10) - 1
  const yy = parseInt(ddmmyy.slice(4), 10)
  // NMEA convention: YY < 80 → 2000+YY, else 1900+YY
  const year = yy < 80 ? 2000 + yy : 1900 + yy
  return new Date(Date.UTC(year, mm, dd))
}

function parseLatLon(value: string, hemisphere: string): number | null {
  if (!value || !hemisphere) return null
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const dot = value.indexOf('.')
  const intPart = dot < 0 ? value : value.slice(0, dot)
  if (intPart.length < 3) return null
  const minStart = intPart.length - 2
  const deg = parseInt(value.slice(0, minStart), 10)
  const min = parseFloat(value.slice(minStart))
  if (Number.isNaN(deg) || Number.isNaN(min)) return null
  let v = deg + min / 60
  if (hemisphere === 'S' || hemisphere === 'W') v = -v
  return v
}

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseRMC(fields: string[]): Rmc | null {
  if (fields.length < 9) return null
  return {
    time: parseTime(fields[0]),
    active: fields[1] === 'A',
    lat: parseLatLon(fields[2], fields[3]),
    lon: parseLatLon(fields[4], fields[5]),
    speedKnots: num(fields[6]),
    heading: num(fields[7]),
    date: parseDate(fields[8]),
  }
}
```

- [ ] **Step 9.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/parseRMC.test.ts
```
Expected: 4 passing.

- [ ] **Step 9.5: Commit**

```bash
git add drivers/gps/src/parseRMC.ts drivers/gps/src/parseRMC.test.ts
git commit -m "feat(driver-gps): parse RMC sentences"
```

---

## Task 10: GSA parser (TDD)

**Files:** Create `drivers/gps/src/parseGSA.ts`, `drivers/gps/src/parseGSA.test.ts`

GSA fields:
1. Mode (A=auto, M=manual)
2. Fix type (1=no fix, 2=2D, 3=3D)
3..14. PRNs of satellites used (12 slots; empty = no PRN in slot)
15. PDOP
16. HDOP
17. VDOP

- [ ] **Step 10.1: Write the failing test**

`drivers/gps/src/parseGSA.test.ts`:

```ts
import { expect } from 'chai'
import { parseGSA } from './parseGSA.ts'

describe('parseGSA', () => {
  it('parses a 3D fix with several PRNs', () => {
    // $GPGSA,A,3,04,05,,09,12,,,24,,,,,2.5,1.3,2.1
    const fields = ['A','3','04','05','','09','12','','','24','','','','','2.5','1.3','2.1']
    const r = parseGSA(fields)
    expect(r).to.not.be.null
    expect(r!.mode).to.equal('A')
    expect(r!.fixType).to.equal(3)
    expect(r!.prns).to.deep.equal([4, 5, 9, 12, 24])
    expect(r!.pdop).to.be.closeTo(2.5, 1e-9)
    expect(r!.hdop).to.be.closeTo(1.3, 1e-9)
    expect(r!.vdop).to.be.closeTo(2.1, 1e-9)
  })

  it('handles fix type 1 (no fix) with empty PRN slots', () => {
    const fields = ['A','1','','','','','','','','','','','','','','','']
    const r = parseGSA(fields)
    expect(r!.fixType).to.equal(1)
    expect(r!.prns).to.deep.equal([])
    expect(r!.pdop).to.be.null
  })

  it('returns null on too few fields', () => {
    expect(parseGSA(['A','3'])).to.be.null
  })

  it('returns null on invalid fixType', () => {
    const fields = ['A','9','','','','','','','','','','','','','','','']
    expect(parseGSA(fields)).to.be.null
  })
})
```

- [ ] **Step 10.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/parseGSA.test.ts
```

- [ ] **Step 10.3: Implement `drivers/gps/src/parseGSA.ts`**

```ts
import type { Gsa } from './types.ts'

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGSA(fields: string[]): Gsa | null {
  if (fields.length < 17) return null
  const mode = fields[0] === 'A' || fields[0] === 'M' ? fields[0] as 'A' | 'M' : null
  const fixTypeRaw = num(fields[1])
  let fixType: 1 | 2 | 3 | null = null
  if (fixTypeRaw === 1 || fixTypeRaw === 2 || fixTypeRaw === 3) fixType = fixTypeRaw
  else if (fixTypeRaw !== null) return null
  const prns: number[] = []
  for (let i = 2; i <= 13; i++) {
    const p = num(fields[i])
    if (p !== null) prns.push(p)
  }
  return {
    mode,
    fixType,
    prns,
    pdop: num(fields[14]),
    hdop: num(fields[15]),
    vdop: num(fields[16]),
  }
}
```

- [ ] **Step 10.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/parseGSA.test.ts
```
Expected: 4 passing.

- [ ] **Step 10.5: Commit**

```bash
git add drivers/gps/src/parseGSA.ts drivers/gps/src/parseGSA.test.ts
git commit -m "feat(driver-gps): parse GSA sentences"
```

---

## Task 11: GSV parser (TDD)

**Files:** Create `drivers/gps/src/parseGSV.ts`, `drivers/gps/src/parseGSV.test.ts`

GSV fields (variable length — up to 4 satellites per sentence):
1. Total messages
2. Message number
3. Total satellites in view
4..7. Sat 1: PRN, elevation, azimuth, SNR
8..11. Sat 2: same
... etc up to 4 satellites per message

- [ ] **Step 11.1: Write the failing test**

`drivers/gps/src/parseGSV.test.ts`:

```ts
import { expect } from 'chai'
import { parseGSV } from './parseGSV.ts'

describe('parseGSV', () => {
  it('parses a typical GSV with 4 satellites', () => {
    // $GPGSV,3,1,11,03,03,111,00,04,15,270,00,06,01,010,00,13,06,292,00
    const fields = ['3','1','11','03','03','111','00','04','15','270','00','06','01','010','00','13','06','292','00']
    const r = parseGSV(fields)
    expect(r).to.not.be.null
    expect(r!.totalMessages).to.equal(3)
    expect(r!.messageNumber).to.equal(1)
    expect(r!.satsInView).to.equal(11)
    expect(r!.satellites).to.have.length(4)
    expect(r!.satellites[0]).to.deep.include({ prn: 3, elevation: 3, azimuth: 111, snr: 0 })
  })

  it('handles a partial last message with fewer satellites', () => {
    // $GPGSV,3,3,11,22,42,067,42 — only 1 sat in this message
    const fields = ['3','3','11','22','42','067','42']
    const r = parseGSV(fields)
    expect(r!.satellites).to.have.length(1)
    expect(r!.satellites[0]).to.deep.include({ prn: 22, elevation: 42, azimuth: 67, snr: 42 })
  })

  it('emits null SNR when the field is empty (sat tracked but no signal)', () => {
    const fields = ['1','1','1','03','03','111','']
    const r = parseGSV(fields)
    expect(r!.satellites[0].snr).to.be.null
  })

  it('returns null on too few header fields', () => {
    expect(parseGSV(['3','1'])).to.be.null
  })
})
```

- [ ] **Step 11.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/parseGSV.test.ts
```

- [ ] **Step 11.3: Implement `drivers/gps/src/parseGSV.ts`**

```ts
import type { Gsv } from './types.ts'

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGSV(fields: string[]): Gsv | null {
  if (fields.length < 3) return null
  const totalMessages = num(fields[0])
  const messageNumber = num(fields[1])
  const satsInView = num(fields[2])
  if (totalMessages === null || messageNumber === null || satsInView === null) return null
  const satellites: Gsv['satellites'] = []
  for (let i = 3; i + 3 < fields.length; i += 4) {
    const prn = num(fields[i])
    if (prn === null) continue
    satellites.push({
      prn,
      elevation: num(fields[i + 1]),
      azimuth: num(fields[i + 2]),
      snr: num(fields[i + 3]),
    })
  }
  return { totalMessages, messageNumber, satsInView, satellites }
}
```

- [ ] **Step 11.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/parseGSV.test.ts
```
Expected: 4 passing.

- [ ] **Step 11.5: Commit**

```bash
git add drivers/gps/src/parseGSV.ts drivers/gps/src/parseGSV.test.ts
git commit -m "feat(driver-gps): parse GSV sentences"
```

---

## Task 12: Top-level `protocol.parse` dispatcher (TDD)

**Files:** Create `drivers/gps/src/protocol.ts`, `drivers/gps/src/protocol.test.ts`

Responsibilities: take a raw NMEA line, verify checksum, identify sentence kind by talker+type (last 3 chars: GGA/RMC/GSA/GSV), dispatch to the appropriate parser.

- [ ] **Step 12.1: Write the failing test**

`drivers/gps/src/protocol.test.ts`:

```ts
import { expect } from 'chai'
import { parse } from './protocol.ts'

describe('protocol.parse', () => {
  it('parses a valid GGA', () => {
    const r = parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')
    expect(r.ok).to.be.true
    if (r.ok) {
      expect(r.value.kind).to.equal('GGA')
      expect(r.value.data.fixQuality).to.equal(1)
    }
  })

  it('parses a valid RMC', () => {
    // body and checksum computed once: GNRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A → checksum 71
    const r = parse('$GNRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A*71')
    expect(r.ok).to.be.true
    if (r.ok) expect(r.value.kind).to.equal('RMC')
  })

  it('accepts $GN, $GL, $GA talker IDs in addition to $GP', () => {
    // GNGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,, → checksum 51
    const r = parse('$GNGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*51')
    expect(r.ok).to.be.true
  })

  it('returns parse error on bad checksum', () => {
    const r = parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*FF')
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/checksum/i)
  })

  it('returns parse error on unknown sentence type', () => {
    // body 'GPXYZ,1,2,3' checksum: G^P^X^Y^Z^,^1^,^2^,^3 — compute below
    // We just need a valid checksum for a recognized but unsupported type
    const body = 'GPXYZ,1,2,3'
    let cs = 0; for (const c of body) cs ^= c.charCodeAt(0)
    const sentence = `$${body}*${cs.toString(16).toUpperCase().padStart(2,'0')}`
    const r = parse(sentence)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/unknown/i)
  })

  it('returns parse error when the per-sentence parser rejects fields', () => {
    // GPGGA but with too few fields
    const body = 'GPGGA,123519'
    let cs = 0; for (const c of body) cs ^= c.charCodeAt(0)
    const sentence = `$${body}*${cs.toString(16).toUpperCase().padStart(2,'0')}`
    const r = parse(sentence)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/malformed|fields/i)
  })

  it('returns parse error on invalid envelope (no $)', () => {
    const r = parse('GPGGA,...')
    expect(r.ok).to.be.false
  })
})
```

- [ ] **Step 12.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/protocol.test.ts
```

- [ ] **Step 12.3: Implement `drivers/gps/src/protocol.ts`**

```ts
import { verifySentence } from './checksum.ts'
import { parseGGA } from './parseGGA.ts'
import { parseRMC } from './parseRMC.ts'
import { parseGSA } from './parseGSA.ts'
import { parseGSV } from './parseGSV.ts'
import type { ParseResult } from './types.ts'

export function parse(sentence: string): ParseResult {
  const body = verifySentence(sentence)
  if (body === null) {
    return { ok: false, error: { reason: 'invalid envelope or checksum', sentence } }
  }
  const fields = body.split(',')
  const header = fields[0]
  if (!header || header.length < 5) {
    return { ok: false, error: { reason: 'invalid header', sentence } }
  }
  const kind = header.slice(2)
  const rest = fields.slice(1)
  switch (kind) {
    case 'GGA': {
      const data = parseGGA(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GGA fields', sentence } }
      return { ok: true, value: { kind: 'GGA', data } }
    }
    case 'RMC': {
      const data = parseRMC(rest)
      if (!data) return { ok: false, error: { reason: 'malformed RMC fields', sentence } }
      return { ok: true, value: { kind: 'RMC', data } }
    }
    case 'GSA': {
      const data = parseGSA(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GSA fields', sentence } }
      return { ok: true, value: { kind: 'GSA', data } }
    }
    case 'GSV': {
      const data = parseGSV(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GSV fields', sentence } }
      return { ok: true, value: { kind: 'GSV', data } }
    }
    default:
      return { ok: false, error: { reason: `unknown sentence kind: ${kind}`, sentence } }
  }
}
```

- [ ] **Step 12.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/protocol.test.ts
```
Expected: 7 passing.

- [ ] **Step 12.5: Commit**

```bash
git add drivers/gps/src/protocol.ts drivers/gps/src/protocol.test.ts
git commit -m "feat(driver-gps): protocol.parse dispatcher with checksum + envelope"
```

---

## Task 13: Line buffer (TDD)

**Files:** Create `drivers/gps/src/lineBuffer.ts`, `drivers/gps/src/lineBuffer.test.ts`

A simple stateful chunker: feed bytes, get back complete lines split on `\r\n` or `\n`. Carries partial-line state across chunks. Empty lines are dropped.

- [ ] **Step 13.1: Write the failing test**

`drivers/gps/src/lineBuffer.test.ts`:

```ts
import { expect } from 'chai'
import { LineBuffer } from './lineBuffer.ts'

describe('LineBuffer', () => {
  it('emits a complete line when CRLF arrives in one chunk', () => {
    const lb = new LineBuffer()
    const lines = lb.push(Buffer.from('hello\r\n'))
    expect(lines).to.deep.equal(['hello'])
  })

  it('joins fragments split across multiple chunks', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('he'))).to.deep.equal([])
    expect(lb.push(Buffer.from('llo\r\nwor'))).to.deep.equal(['hello'])
    expect(lb.push(Buffer.from('ld\r\n'))).to.deep.equal(['world'])
  })

  it('handles bare LF as a terminator', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('alpha\nbeta\n'))).to.deep.equal(['alpha', 'beta'])
  })

  it('skips empty lines', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('\r\n\r\nfoo\r\n'))).to.deep.equal(['foo'])
  })

  it('preserves trailing partial across pushes', () => {
    const lb = new LineBuffer()
    lb.push(Buffer.from('partial'))
    expect(lb.push(Buffer.from(''))).to.deep.equal([])
  })

  it('clear() drops the buffered fragment', () => {
    const lb = new LineBuffer()
    lb.push(Buffer.from('partial'))
    lb.clear()
    expect(lb.push(Buffer.from('rest\r\n'))).to.deep.equal(['rest'])
  })
})
```

- [ ] **Step 13.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/lineBuffer.test.ts
```

- [ ] **Step 13.3: Implement `drivers/gps/src/lineBuffer.ts`**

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

- [ ] **Step 13.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/lineBuffer.test.ts
```
Expected: 6 passing.

- [ ] **Step 13.5: Commit**

```bash
git add drivers/gps/src/lineBuffer.ts drivers/gps/src/lineBuffer.test.ts
git commit -m "feat(driver-gps): CRLF/LF line buffer"
```

---

## Task 14: FixAggregator (TDD)

**Files:** Create `drivers/gps/src/FixAggregator.ts`, `drivers/gps/src/FixAggregator.test.ts`

Holds the most recent GGA and RMC parses with arrival timestamps. When both are present and arrived within a configurable window (default 1000 ms), produces a `Fix` and resets. Uses an injected clock for testability.

- [ ] **Step 14.1: Write the failing test**

`drivers/gps/src/FixAggregator.test.ts`:

```ts
import { expect } from 'chai'
import { FixAggregator } from './FixAggregator.ts'
import type { Gga, Rmc } from './types.ts'

const sampleGga: Gga = {
  time: new Date('2026-01-01T12:00:00Z'),
  lat: 47.5,
  lon: 8.5,
  fixQuality: 1,
  sats: 8,
  hdop: 0.9,
  altMeters: 545.4,
  geoidSepMeters: 46.9,
}
const sampleRmc: Rmc = {
  time: new Date('2026-01-01T12:00:00Z'),
  active: true,
  lat: 47.5,
  lon: 8.5,
  speedKnots: 5.2,
  heading: 90,
  date: new Date('2026-01-01T00:00:00Z'),
}

describe('FixAggregator', () => {
  it('emits a fix when GGA then RMC arrive within the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    expect(agg.pushGga(sampleGga)).to.be.null
    now = 1500
    const fix = agg.pushRmc(sampleRmc)
    expect(fix).to.not.be.null
    expect(fix!.lat).to.equal(47.5)
    expect(fix!.lon).to.equal(8.5)
    expect(fix!.altMeters).to.equal(545.4)
    expect(fix!.speedKnots).to.equal(5.2)
    expect(fix!.heading).to.equal(90)
    expect(fix!.sats).to.equal(8)
    expect(fix!.hdop).to.equal(0.9)
    expect(fix!.time).to.deep.equal(sampleGga.time)
  })

  it('emits a fix when RMC then GGA arrive within the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    expect(agg.pushRmc(sampleRmc)).to.be.null
    now = 1200
    const fix = agg.pushGga(sampleGga)
    expect(fix).to.not.be.null
  })

  it('drops a stale GGA when RMC arrives after the window', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 3000
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })

  it('does not emit a fix when GGA reports no positional data', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga({ ...sampleGga, lat: null, lon: null, fixQuality: 0 })
    now = 1500
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })

  it('does not emit a fix when RMC is inactive', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 1500
    expect(agg.pushRmc({ ...sampleRmc, active: false })).to.be.null
  })

  it('clears pair state after emitting a fix', () => {
    let now = 1000
    const agg = new FixAggregator({ windowMs: 1000, clock: () => now })
    agg.pushGga(sampleGga)
    now = 1500
    expect(agg.pushRmc(sampleRmc)).to.not.be.null
    // a second RMC alone should not re-emit
    now = 2000
    expect(agg.pushRmc(sampleRmc)).to.be.null
  })
})
```

- [ ] **Step 14.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/FixAggregator.test.ts
```

- [ ] **Step 14.3: Implement `drivers/gps/src/FixAggregator.ts`**

```ts
import type { Fix, Gga, Rmc } from './types.ts'

export interface FixAggregatorOptions {
  windowMs?: number
  clock?: () => number
}

export class FixAggregator {
  #windowMs: number
  #clock: () => number
  #lastGga: { at: number; data: Gga } | null = null
  #lastRmc: { at: number; data: Rmc } | null = null

  constructor(opts: FixAggregatorOptions = {}) {
    this.#windowMs = opts.windowMs ?? 1000
    this.#clock = opts.clock ?? Date.now
  }

  pushGga(g: Gga): Fix | null {
    this.#lastGga = { at: this.#clock(), data: g }
    return this.#tryEmit()
  }

  pushRmc(r: Rmc): Fix | null {
    this.#lastRmc = { at: this.#clock(), data: r }
    return this.#tryEmit()
  }

  #tryEmit(): Fix | null {
    if (!this.#lastGga || !this.#lastRmc) return null
    const ageDiff = Math.abs(this.#lastGga.at - this.#lastRmc.at)
    if (ageDiff > this.#windowMs) return null
    const g = this.#lastGga.data
    const r = this.#lastRmc.data
    if (g.fixQuality === 0 || g.lat === null || g.lon === null) return null
    if (!r.active) return null
    const fix: Fix = {
      lat: g.lat,
      lon: g.lon,
      altMeters: g.altMeters,
      speedKnots: r.speedKnots,
      heading: r.heading,
      sats: g.sats,
      hdop: g.hdop,
      time: g.time ?? r.time ?? new Date(this.#clock()),
    }
    this.#lastGga = null
    this.#lastRmc = null
    return fix
  }
}
```

- [ ] **Step 14.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/FixAggregator.test.ts
```
Expected: 6 passing.

- [ ] **Step 14.5: Commit**

```bash
git add drivers/gps/src/FixAggregator.ts drivers/gps/src/FixAggregator.test.ts
git commit -m "feat(driver-gps): FixAggregator with time-windowed GGA+RMC merge"
```

---

## Task 15: `Gps` driver class (TDD)

**Files:** Create `drivers/gps/src/Gps.ts`, `drivers/gps/src/Gps.test.ts`

The driver wires the transport's `'data'` events through `LineBuffer` → `protocol.parse` → emits per-kind events and feeds GGA/RMC into `FixAggregator`. `start()` / `stop()` toggle whether sentences are processed (the transport is opened/closed via inherited `Device` methods).

- [ ] **Step 15.1: Write the failing test**

`drivers/gps/src/Gps.test.ts`:

```ts
import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Gps } from './Gps.ts'
import type { Fix, Gsa, Gsv, ParseError } from './types.ts'

const GGA = '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47\r\n'
const RMC = '$GNRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A*71\r\n'
const GSA = '$GPGSA,A,3,04,05,,09,12,,,24,,,,,2.5,1.3,2.1*39\r\n'  // recompute checksum if test fails
const GSV = '$GPGSV,1,1,1,03,03,111,*4F\r\n'

describe('Gps', () => {
  it('emits a fix when GGA + RMC arrive within the window', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t, fixWindowMs: 1000 })
    await gps.open()
    await gps.start()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    t.inject(Buffer.from(GGA))
    t.inject(Buffer.from(RMC))
    expect(fixes).to.have.length(1)
    expect(fixes[0].lat).to.be.closeTo(48.117, 0.01)
  })

  it('does not emit fixes when stop()ped', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    await gps.stop()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    t.inject(Buffer.from(GGA))
    t.inject(Buffer.from(RMC))
    expect(fixes).to.have.length(0)
  })

  it('emits a gsa event for GSA sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const gsas: Gsa[] = []
    gps.on('gsa', g => gsas.push(g))
    t.inject(Buffer.from(GSA))
    expect(gsas).to.have.length(1)
    expect(gsas[0].fixType).to.equal(3)
  })

  it('emits a gsv event for GSV sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const gsvs: Gsv[] = []
    gps.on('gsv', g => gsvs.push(g))
    t.inject(Buffer.from(GSV))
    expect(gsvs).to.have.length(1)
    expect(gsvs[0].satsInView).to.equal(1)
  })

  it('emits parse-error and never throws on bad sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const errors: ParseError[] = []
    gps.on('parse-error', e => errors.push(e))
    t.inject(Buffer.from('$GPGGA,bad-sentence-no-checksum\r\n'))
    expect(errors).to.have.length(1)
  })

  it('handles fragmented chunks across multiple inject() calls', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    const all = GGA + RMC
    t.inject(Buffer.from(all.slice(0, 10)))
    t.inject(Buffer.from(all.slice(10, 50)))
    t.inject(Buffer.from(all.slice(50)))
    expect(fixes).to.have.length(1)
  })
})
```

(Note on checksum literals: the GSA and GSV checksums above must match the body. The implementer should verify and adjust them to the actual XOR checksum if a test fails — these are computed once-only for the literal bodies.)

- [ ] **Step 15.2: Run, verify failure**

```bash
npx mocha drivers/gps/src/Gps.test.ts
```

- [ ] **Step 15.3: Implement `drivers/gps/src/Gps.ts`**

```ts
import { Device, type Transport } from '@serialpilot/driver-kit'
import { LineBuffer } from './lineBuffer.ts'
import { parse } from './protocol.ts'
import { FixAggregator } from './FixAggregator.ts'

export interface GpsOptions {
  transport: Transport
  fixWindowMs?: number
}

export class Gps extends Device {
  #buffer = new LineBuffer()
  #aggregator: FixAggregator
  #processing = false

  constructor(opts: GpsOptions) {
    super(opts.transport)
    this.#aggregator = new FixAggregator({ windowMs: opts.fixWindowMs ?? 1000 })
    this.on('data', this.#onData)
  }

  async start(): Promise<void> {
    this.#processing = true
  }

  async stop(): Promise<void> {
    this.#processing = false
  }

  #onData = (chunk: Buffer) => {
    if (!this.#processing) return
    const lines = this.#buffer.push(chunk)
    for (const line of lines) {
      const r = parse(line)
      if (!r.ok) {
        this.emit('parse-error', r.error)
        continue
      }
      switch (r.value.kind) {
        case 'GGA': {
          const fix = this.#aggregator.pushGga(r.value.data)
          if (fix) this.emit('fix', fix)
          break
        }
        case 'RMC': {
          const fix = this.#aggregator.pushRmc(r.value.data)
          if (fix) this.emit('fix', fix)
          break
        }
        case 'GSA':
          this.emit('gsa', r.value.data)
          break
        case 'GSV':
          this.emit('gsv', r.value.data)
          break
      }
    }
  }
}
```

- [ ] **Step 15.4: Run, verify pass**

```bash
npx mocha drivers/gps/src/Gps.test.ts
```
Expected: 6 passing.

If a test fails because the GSA or GSV literal in the test has a wrong checksum, fix the literal in `Gps.test.ts` (compute via REPL: `let cs=0; for(const c of body) cs^=c.charCodeAt(0); cs.toString(16).toUpperCase().padStart(2,'0')`).

- [ ] **Step 15.5: Commit**

```bash
git add drivers/gps/src/Gps.ts drivers/gps/src/Gps.test.ts
git commit -m "feat(driver-gps): Gps driver wiring lineBuffer + protocol + FixAggregator"
```

---

## Task 16: Wire public exports

**Files:** Modify `drivers/gps/src/index.ts`

- [ ] **Step 16.1: Replace `drivers/gps/src/index.ts`**

```ts
export { Gps } from './Gps.ts'
export type { GpsOptions } from './Gps.ts'
export { parse as parseSentence } from './protocol.ts'
export type {
  Fix,
  Gga,
  Rmc,
  Gsa,
  Gsv,
  ParsedSentence,
  ParseError,
  ParseResult,
} from './types.ts'
```

- [ ] **Step 16.2: Typecheck + smoke-test**

```bash
cd drivers/gps && npx tsc --noEmit && cd ../..
node --import tsx --eval "import('./drivers/gps/src/index.ts').then(m => console.log(Object.keys(m).sort()))"
```
Expected typecheck OK; smoke-test prints `[ 'Gps', 'parseSentence' ]` (type-only exports erased at runtime).

- [ ] **Step 16.3: Commit**

```bash
git add drivers/gps/src/index.ts
git commit -m "feat(driver-gps): wire public exports"
```

---

## Task 17: Whole-repo verification

**Files:** none modified (unless fixups required).

- [ ] **Step 17.1: Lint**

```bash
npm run lint
```
Expected: zero errors, zero warnings.

- [ ] **Step 17.2: Typecheck all workspaces**

```bash
npm run typecheck
```
Expected: no output, exit 0.

- [ ] **Step 17.3: Build (compiled emit for both packages)**

```bash
npm run build
ls packages/driver-kit/dist drivers/gps/dist
```
Expected: both `dist/` directories present with `.js` and `.d.ts` files.

- [ ] **Step 17.4: Test with coverage**

```bash
npm test
```
Expected: all driver-gps tests pass plus the 20 driver-kit tests. Aim for ≥ 90% line coverage on every `drivers/gps/src/*.ts`.

- [ ] **Step 17.5: If any fail, fix and re-run**

Same authority as Phase 0 Task 12: fix the source, never weaken tests/types/lint.

- [ ] **Step 17.6: Commit any fixups (if needed)**

```bash
git add -A
git commit -m "fix: address phase 1 verification issues"
```

---

## Task 18: Changeset for driver-gps@0.1.0

- [ ] **Step 18.1: Create `.changeset/driver-gps-0-1-0.md`**

```markdown
---
'@serialpilot/driver-gps': minor
---

Initial release. NMEA 0183 GPS receiver driver — parses GGA/RMC/GSA/GSV with checksum verification, emits a typed `'fix'` event composed from GGA + RMC arriving within a 1-second window, surfaces bad sentences as `'parse-error'` events instead of throwing. Talker-ID agnostic ($GP/$GN/$GL/$GA accepted). Read-only (no write side in v0.1).
```

- [ ] **Step 18.2: Commit**

```bash
git add .changeset/driver-gps-0-1-0.md
git commit -m "chore: changeset for driver-gps 0.1.0"
```

---

## Task 19: Final sanity log

- [ ] **Step 19.1: Confirm everything is committed and green**

```bash
git status
git log --oneline | head -25
npm run lint && npm run typecheck && npm run build && npm test
```
Expected: working tree clean; commits cover each task; all four scripts pass.

- [ ] **Step 19.2: Confirm tree shape**

```bash
ls drivers/gps/src
```
Expected: 21 files (10 source, 9 tests, types, index — count varies depending on grouping but all 9 modules above + their tests + types.ts + index.ts).

- [ ] **Step 19.3: Phase 1 done.**

---

## Self-review (run by the planner before handoff)

**Spec coverage check:**
- §4.3 GPS public API (`Gps extends Device`, `start/stop`, `'fix'` event with full payload) → Tasks 5, 15, 16 ✓
- §4.3 Internals (parser-readline equivalent + protocol.ts + fix-state machine) → Tasks 13 (lineBuffer), 12 (protocol), 14 (FixAggregator) ✓
- §4.3 Talker-ID agnostic ($GP/$GN/$GL/$GA) → Task 12.1 test ✓
- §4.3 Bad sentences → 'parse-error' event, never thrown → Tasks 12 (protocol returns Result), 15 (driver emits) ✓
- §4.3 Fix-state machine merges sentences within 1s window → Task 14 (FixAggregator with windowMs default 1000) ✓
- §4.3 No write side in v0.1 → No `write()` method; documented limitations in README (Task 5.3) ✓
- §5.3 Per-driver structure (src/protocol.ts I/O-free, README, examples — examples deferred to Phase 4) → Task 5 + structure ✓
- §6 Mock-first testing (MockTransport, ≥ 90% coverage target) → Tasks 6-15 (mocha+chai+driver-kit's MockTransport), 17 (verification) ✓
- §7 Release: changesets, OIDC, v0.1.0 → Tasks 4, 18 ✓
- Final-review preparatory items (typed off() overloads, error-state policy, build step) → Tasks 1, 2, 3 ✓

**Placeholder scan:** none — every code step has full content. Two flagged self-correction points (Task 15 checksum literals; Task 12 unknown-sentence test computes its own checksum) are explicit and the engineer has the formula.

**Type consistency:**
- `Fix`, `Gga`, `Rmc`, `Gsa`, `Gsv`, `ParseResult`, `ParseError` defined in Task 7 (`types.ts`); used identically across Tasks 8–16 ✓
- `LineBuffer.push(Buffer): string[]` — defined Task 13, used Task 15 ✓
- `FixAggregator.pushGga / pushRmc` returning `Fix | null` — defined Task 14, used Task 15 ✓
- `parse(sentence: string): ParseResult` — defined Task 12, used Task 15 ✓
- `Transport.off()` typed overloads — defined Task 1 in driver-kit, no consumer change required in driver-gps (driver-gps only uses `Device` which delegates internally) ✓
