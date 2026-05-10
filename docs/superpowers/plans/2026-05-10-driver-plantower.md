# Plantower Driver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@serialpilot/driver-plantower@0.1.0` — a read-only Plantower PM sensor driver for PMS5003, PMS1003, and PMS3003.

**Architecture:** Read-only event stream (GPS pattern). `Plantower extends Device` uses a `FrameParser` to detect complete binary frames from inbound byte chunks, then `parseFrame()` decodes each frame into typed `Reading`/`CompactReading` events. No `RequestQueue` — active mode only.

**Tech Stack:** TypeScript, Node.js >=20, `@serialpilot/driver-kit` (Device, Transport, MockTransport), Mocha + Chai, tsx for ESM test runner.

---

## Task 1: Package skeleton

**Files:**
- Create: `drivers/plantower/package.json`
- Create: `drivers/plantower/tsconfig.json`
- Create: `drivers/plantower/src/types.ts`

- [ ] **Step 1: Create package directory**

```bash
mkdir -p drivers/plantower/src
```

- [ ] **Step 2: Create `drivers/plantower/package.json`**

```json
{
  "name": "@serialpilot/driver-plantower",
  "version": "0.1.0",
  "description": "Plantower PM sensor driver for serialpilot — PMS5003, PMS1003, PMS3003 particulate matter readings.",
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
    "directory": "drivers/plantower"
  },
  "publishConfig": { "access": "public" },
  "keywords": ["serialpilot", "driver", "plantower", "pms5003", "pms1003", "pms3003", "air-quality", "particulate"]
}
```

- [ ] **Step 3: Create `drivers/plantower/tsconfig.json`**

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

- [ ] **Step 4: Create `drivers/plantower/src/types.ts`**

```ts
export interface Reading {
  pm1_0Cf1: number
  pm2_5Cf1: number
  pm10Cf1: number
  pm1_0: number
  pm2_5: number
  pm10: number
  particles0_3: number
  particles0_5: number
  particles1_0: number
  particles2_5: number
  particles5_0: number
  particles10: number
}

export interface CompactReading {
  pm1_0Cf1: number
  pm2_5Cf1: number
  pm10Cf1: number
  pm1_0: number
  pm2_5: number
  pm10: number
}

export interface RawReading {
  model: 'PMS5003' | 'PMS1003' | 'PMS3003'
  frameLength: number
  words: number[]
  checksumOk: boolean
}

export interface ParseError {
  reason: string
}

export type ParseResult =
  | { ok: true, kind: 'full', data: Reading, raw: RawReading }
  | { ok: true, kind: 'compact', data: CompactReading, raw: RawReading }
  | { ok: false, error: ParseError }
```

- [ ] **Step 5: Install and verify**

```bash
npm install
npm run build --workspace @serialpilot/driver-plantower
```

Expected: build succeeds with no errors.

- [ ] **Step 6: Commit**

```bash
git add drivers/plantower/
git commit -m "feat(driver-plantower): package skeleton + types"
```

---

## Task 2: FrameParser (TDD)

**Files:**
- Create: `drivers/plantower/src/FrameParser.ts`
- Create: `drivers/plantower/src/FrameParser.test.ts`

- [ ] **Step 1: Write FrameParser tests**

Create `drivers/plantower/src/FrameParser.test.ts`:

```ts
import { expect } from 'chai'
import { FrameParser } from './FrameParser.ts'

// PMS5003/1003 frame: start 0x42 0x4D, frameLength=28 (13 data words + 2 checksum)
// Total bytes = 4 + frameLength = 32
function makeFullFrame(words: number[]): Buffer {
  const frameLength = words.length * 2 + 2 // data words + 2 checksum bytes
  const buf = Buffer.alloc(4 + frameLength)
  buf[0] = 0x42
  buf[1] = 0x4D
  buf.writeUInt16BE(frameLength, 2)
  for (let i = 0; i < words.length; i++) {
    buf.writeUInt16BE(words[i], 4 + i * 2)
  }
  // checksum: sum of bytes from index 0 through (buf.length - 3)
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  buf.writeUInt16BE(sum & 0xFFFF, buf.length - 2)
  return buf
}

// PMS3003 frame: frameLength=20 (7 data words + 2 checksum), total = 24 bytes
function makeCompactFrame(words: number[]): Buffer {
  return makeFullFrame(words) // same framing, different word count
}

describe('FrameParser', () => {
  it('yields a complete frame when all bytes arrive at once', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    words[0] = 1 // pm1_0Cf1
    const frame = makeFullFrame(words)
    const result = p.push(frame)
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('yields nothing when only partial bytes arrive', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const result = p.push(frame.slice(0, 5))
    expect(result).to.have.length(0)
  })

  it('yields a complete frame when bytes arrive one at a time', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    let found: Buffer[] = []
    for (let i = 0; i < frame.length; i++) {
      const result = p.push(frame.slice(i, i + 1))
      found = found.concat(result)
    }
    expect(found).to.have.length(1)
    expect(found[0]).to.deep.equal(frame)
  })

  it('yields two frames when they arrive in one chunk', () => {
    const p = new FrameParser()
    const words1 = Array(13).fill(0)
    const words2 = Array(7).fill(1)
    const frame1 = makeFullFrame(words1)
    const frame2 = makeCompactFrame(words2)
    const result = p.push(Buffer.concat([frame1, frame2]))
    expect(result).to.have.length(2)
    expect(result[0]).to.deep.equal(frame1)
    expect(result[1]).to.deep.equal(frame2)
  })

  it('skips garbage bytes before a valid frame', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const garbage = Buffer.from([0xFF, 0xFE, 0x00])
    const result = p.push(Buffer.concat([garbage, frame]))
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('skips garbage bytes containing a false start (0x42 not followed by 0x4D)', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    const falseStart = Buffer.from([0x42, 0x00, 0x42, 0x4D])
    // The parser should find the real start at the falseStart's 0x42 0x4D
    // but that partial header won't yield a frame; the real frame will come through
    const result = p.push(Buffer.concat([falseStart, frame]))
    // The false 0x42 0x4D inside falseStart will start a frame parse that eventually
    // fails or consumes into the real frame. Let's just verify we get the real frame.
    expect(result.length).to.be.greaterThan(0)
    const realFrame = result.find(f => f[0] === 0x42 && f[1] === 0x4D && f.length === 32)
    expect(realFrame).to.not.be.undefined
  })

  it('clear() resets internal buffer', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    p.push(frame.slice(0, 10))
    p.clear()
    const result = p.push(frame)
    expect(result).to.have.length(1)
  })

  it('yields a PMS3003 compact frame (7 words)', () => {
    const p = new FrameParser()
    const words = Array(7).fill(5)
    const frame = makeCompactFrame(words)
    const result = p.push(frame)
    expect(result).to.have.length(1)
    expect(result[0]).to.deep.equal(frame)
  })

  it('does not yield a frame with bad checksum', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    const frame = makeFullFrame(words)
    // Corrupt a data byte
    const corrupt = Buffer.from(frame)
    corrupt[10] = corrupt[10] ^ 0xFF
    const result = p.push(corrupt)
    expect(result).to.have.length(0)
  })

  it('handles frame where 0x42 appears mid-data without confusing it as start', () => {
    const p = new FrameParser()
    const words = Array(13).fill(0)
    // Set a data word to start with 0x42 followed by 0x4D
    // word at index 3, bytes at offset 4+3*2=10 and 11
    // This would be 0x424D as a uint16 — the parser inside a frame should not treat it as a new start
    words[3] = 0x424D
    const frame = makeFullFrame(words)
    const result = p.push(frame)
    expect(result).to.have.length(1)
    expect(result[0].length).to.equal(32)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx mocha drivers/plantower/src/FrameParser.test.ts
```

Expected: FAIL — `FrameParser` module not found.

- [ ] **Step 3: Implement FrameParser**

Create `drivers/plantower/src/FrameParser.ts`:

```ts
const START_BYTE_1 = 0x42
const START_BYTE_2 = 0x4D

export class FrameParser {
  #buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    this.#buf = Buffer.concat([this.#buf, chunk])
    const frames: Buffer[] = []
    while (this.#buf.length >= 4) {
      const startIdx = this.#findStart()
      if (startIdx === -1) {
        this.#buf = Buffer.alloc(0)
        return frames
      }
      if (startIdx > 0) {
        this.#buf = this.#buf.subarray(startIdx)
      }
      if (this.#buf.length < 4) break
      const frameLength = this.#buf.readUInt16BE(2)
      const totalLen = 4 + frameLength
      if (this.#buf.length < totalLen) break
      const candidate = this.#buf.subarray(0, totalLen)
      if (validateChecksum(candidate)) {
        frames.push(Buffer.from(candidate))
      }
      this.#buf = this.#buf.subarray(totalLen)
    }
    return frames
  }

  clear(): void {
    this.#buf = Buffer.alloc(0)
  }

  #findStart(): number {
    for (let i = 0; i < this.#buf.length - 1; i++) {
      if (this.#buf[i] === START_BYTE_1 && this.#buf[i + 1] === START_BYTE_2) {
        return i
      }
    }
    return -1
  }
}

function validateChecksum(buf: Buffer): boolean {
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  const expected = buf.readUInt16BE(buf.length - 2)
  return (sum & 0xFFFF) === expected
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx mocha drivers/plantower/src/FrameParser.test.ts
```

Expected: all 9 tests pass.

- [ ] **Step 5: Commit**

```bash
git add drivers/plantower/src/FrameParser.ts drivers/plantower/src/FrameParser.test.ts
git commit -m "feat(driver-plantower): FrameParser with checksum validation"
```

---

## Task 3: parseFrame (TDD)

**Files:**
- Create: `drivers/plantower/src/parseFrame.ts`
- Create: `drivers/plantower/src/parseFrame.test.ts`

- [ ] **Step 1: Write parseFrame tests**

Create `drivers/plantower/src/parseFrame.test.ts`:

```ts
import { expect } from 'chai'
import { parseFrame } from './parseFrame.ts'
import type { Reading, CompactReading, RawReading, ParseResult } from './types.ts'

function makeBuf(frameLength: number, words: number[]): Buffer {
  const buf = Buffer.alloc(4 + frameLength)
  buf[0] = 0x42
  buf[1] = 0x4D
  buf.writeUInt16BE(frameLength, 2)
  for (let i = 0; i < words.length; i++) {
    buf.writeUInt16BE(words[i], 4 + i * 2)
  }
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  buf.writeUInt16BE(sum & 0xFFFF, buf.length - 2)
  return buf
}

describe('parseFrame', () => {
  it('parses a PMS5003/1003 full frame (13 words)', () => {
    const words = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
    const buf = makeBuf(28, words)
    const r = parseFrame(buf) as ParseResult & { ok: true, kind: 'full' }
    expect(r.ok).to.be.true
    expect(r.kind).to.equal('full')
    expect(r.data.pm1_0Cf1).to.equal(1)
    expect(r.data.pm2_5Cf1).to.equal(2)
    expect(r.data.pm10Cf1).to.equal(3)
    expect(r.data.pm1_0).to.equal(4)
    expect(r.data.pm2_5).to.equal(5)
    expect(r.data.pm10).to.equal(6)
    expect(r.data.particles0_3).to.equal(7)
    expect(r.data.particles0_5).to.equal(8)
    expect(r.data.particles1_0).to.equal(9)
    expect(r.data.particles2_5).to.equal(10)
    expect(r.data.particles5_0).to.equal(11)
    expect(r.data.particles10).to.equal(12)
    expect(r.raw.model).to.equal('PMS5003')
    expect(r.raw.checksumOk).to.be.true
  })

  it('parses a PMS3003 compact frame (7 words)', () => {
    const words = [10, 20, 30, 10, 20, 30, 40]
    const buf = makeBuf(20, words)
    const r = parseFrame(buf) as ParseResult & { ok: true, kind: 'compact' }
    expect(r.ok).to.be.true
    expect(r.kind).to.equal('compact')
    expect(r.data.pm1_0Cf1).to.equal(10)
    expect(r.data.pm2_5Cf1).to.equal(20)
    expect(r.data.pm10Cf1).to.equal(30)
    expect(r.data.pm1_0).to.equal(10)
    expect(r.data.pm2_5).to.equal(20)
    expect(r.data.pm10).to.equal(30)
    expect(r.raw.model).to.equal('PMS3003')
    expect(r.raw.checksumOk).to.be.true
  })

  it('rejects a buffer with bad start bytes', () => {
    const buf = Buffer.alloc(32)
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/start/i)
  })

  it('rejects a buffer with wrong length (too short)', () => {
    const buf = Buffer.alloc(10)
    buf[0] = 0x42
    buf[1] = 0x4D
    buf.writeUInt16BE(28, 2) // says 28 + 4 = 32 bytes needed, only 10 present
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/length/i)
  })

  it('rejects a buffer with bad checksum', () => {
    const words = Array(13).fill(0)
    const buf = makeBuf(28, words)
    buf[10] = buf[10] ^ 0xFF // corrupt a byte
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/checksum/i)
  })

  it('rejects an unexpected frame length', () => {
    const words = Array(5).fill(0)
    const buf = makeBuf(12, words) // frameLength=12, not 20 or 28
    const r = parseFrame(buf)
    expect(r.ok).to.be.false
    if (!r.ok) expect(r.error.reason).to.match(/frame length/i)
  })

  it('includes all raw words in RawReading', () => {
    const words = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300]
    const buf = makeBuf(28, words)
    const r = parseFrame(buf) as ParseResult & { ok: true }
    if (!r.ok) throw new Error('expected ok')
    expect(r.raw.words).to.deep.equal(words)
    expect(r.raw.frameLength).to.equal(28)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx mocha drivers/plantower/src/parseFrame.test.ts
```

Expected: FAIL — `parseFrame` module not found.

- [ ] **Step 3: Implement parseFrame**

Create `drivers/plantower/src/parseFrame.ts`:

```ts
import type { Reading, CompactReading, RawReading, ParseResult } from './types.ts'

const FRAME_LENGTHS = new Set([20, 28])

export function parseFrame(buf: Buffer): ParseResult {
  if (buf.length < 4) {
    return { ok: false, error: { reason: `buffer too short: ${buf.length}` } }
  }
  if (buf[0] !== 0x42 || buf[1] !== 0x4D) {
    return { ok: false, error: { reason: 'invalid start bytes' } }
  }
  const frameLength = buf.readUInt16BE(2)
  const totalLen = 4 + frameLength
  if (buf.length < totalLen) {
    return { ok: false, error: { reason: `buffer too short: have ${buf.length}, need ${totalLen}` } }
  }
  const relevant = buf.subarray(0, totalLen)
  let sum = 0
  for (let i = 0; i < relevant.length - 2; i++) sum += relevant[i]
  const expectedChecksum = relevant.readUInt16BE(relevant.length - 2)
  const checksumOk = (sum & 0xFFFF) === expectedChecksum
  if (!checksumOk) {
    return { ok: false, error: { reason: 'checksum mismatch' } }
  }
  if (!FRAME_LENGTHS.has(frameLength)) {
    return { ok: false, error: { reason: `unexpected frame length: ${frameLength}` } }
  }
  const wordCount = (frameLength - 2) / 2
  const words: number[] = []
  for (let i = 0; i < wordCount; i++) {
    words.push(relevant.readUInt16BE(4 + i * 2))
  }
  if (frameLength === 28) {
    const data: Reading = {
      pm1_0Cf1: words[0],
      pm2_5Cf1: words[1],
      pm10Cf1: words[2],
      pm1_0: words[3],
      pm2_5: words[4],
      pm10: words[5],
      particles0_3: words[6],
      particles0_5: words[7],
      particles1_0: words[8],
      particles2_5: words[9],
      particles5_0: words[10],
      particles10: words[11],
    }
    const raw: RawReading = { model: 'PMS5003', frameLength, words, checksumOk: true }
    return { ok: true, kind: 'full', data, raw }
  }
  // frameLength === 20
  const data: CompactReading = {
    pm1_0Cf1: words[0],
    pm2_5Cf1: words[1],
    pm10Cf1: words[2],
    pm1_0: words[3],
    pm2_5: words[4],
    pm10: words[5],
  }
  const raw: RawReading = { model: 'PMS3003', frameLength, words, checksumOk: true }
  return { ok: true, kind: 'compact', data, raw }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx mocha drivers/plantower/src/parseFrame.test.ts
```

Expected: all 7 tests pass.

- [ ] **Step 5: Commit**

```bash
git add drivers/plantower/src/parseFrame.ts drivers/plantower/src/parseFrame.test.ts
git commit -m "feat(driver-plantower): parseFrame with full + compact frame support"
```

---

## Task 4: Plantower main class (TDD)

**Files:**
- Create: `drivers/plantower/src/Plantower.ts`
- Create: `drivers/plantower/src/Plantower.test.ts`

- [ ] **Step 1: Write Plantower integration tests**

Create `drivers/plantower/src/Plantower.test.ts`:

```ts
import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Plantower } from './Plantower.ts'
import type { Reading, CompactReading, RawReading, ParseError } from './types.ts'

function makeFullFrame(words: number[]): Buffer {
  const frameLength = words.length * 2 + 2
  const buf = Buffer.alloc(4 + frameLength)
  buf[0] = 0x42
  buf[1] = 0x4D
  buf.writeUInt16BE(frameLength, 2)
  for (let i = 0; i < words.length; i++) {
    buf.writeUInt16BE(words[i], 4 + i * 2)
  }
  let sum = 0
  for (let i = 0; i < buf.length - 2; i++) sum += buf[i]
  buf.writeUInt16BE(sum & 0xFFFF, buf.length - 2)
  return buf
}

// PMS5003 standard test frame (13 words)
const PM5003_WORDS = [10, 20, 30, 10, 20, 30, 100, 50, 20, 10, 5, 2, 1]
const PM5003_FRAME = makeFullFrame(PM5003_WORDS)

// PMS3003 standard test frame (7 words)
const PMS3003_WORDS = [10, 20, 30, 10, 20, 30, 5]
const PMS3003_FRAME = makeFullFrame(PMS3003_WORDS)

describe('Plantower', () => {
  it('emits a reading event for a PMS5003 frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
    expect(readings[0].pm2_5).to.equal(20)
    expect(readings[0].particles0_3).to.equal(100)
  })

  it('emits a reading-compact event for a PMS3003 frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const compacts: CompactReading[] = []
    p.on('reading-compact', r => compacts.push(r))
    t.inject(PMS3003_FRAME)
    expect(compacts).to.have.length(1)
    expect(compacts[0].pm2_5).to.equal(20)
  })

  it('emits reading-raw alongside every valid frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const raws: RawReading[] = []
    p.on('reading-raw', r => raws.push(r))
    t.inject(PM5003_FRAME)
    expect(raws).to.have.length(1)
    expect(raws[0].model).to.equal('PMS5003')
    expect(raws[0].checksumOk).to.be.true
  })

  it('emits parse-error for an invalid frame', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const errors: ParseError[] = []
    p.on('parse-error', e => errors.push(e))
    const badFrame = Buffer.from(PM5003_FRAME)
    badFrame[10] ^= 0xFF // corrupt a data byte
    t.inject(badFrame)
    expect(errors).to.have.length(1)
    expect(errors[0].reason).to.match(/checksum/i)
  })

  it('does not emit events when stop()ped', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    await p.stop()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(0)
  })

  it('handles fragmented chunks across multiple inject() calls', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME.slice(0, 10))
    t.inject(PM5003_FRAME.slice(10, 20))
    t.inject(PM5003_FRAME.slice(20))
    expect(readings).to.have.length(1)
    expect(readings[0].pm2_5).to.equal(20)
  })

  it('clears buffer on stop()', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    // Inject partial frame
    t.inject(PM5003_FRAME.slice(0, 10))
    await p.stop()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    // Inject a full frame after restart
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
  })

  it('handles multiple frames in a single chunk', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(Buffer.concat([PM5003_FRAME, PM5003_FRAME]))
    expect(readings).to.have.length(2)
  })

  it('emits both reading and reading-raw for PMS5003', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    await p.start()
    const readings: Reading[] = []
    const raws: RawReading[] = []
    p.on('reading', r => readings.push(r))
    p.on('reading-raw', r => raws.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(1)
    expect(raws).to.have.length(1)
  })

  it('does not emit before start() is called', async () => {
    const t = new MockTransport()
    const p = new Plantower({ transport: t })
    await p.open()
    // NOT calling start()
    const readings: Reading[] = []
    p.on('reading', r => readings.push(r))
    t.inject(PM5003_FRAME)
    expect(readings).to.have.length(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx mocha drivers/plantower/src/Plantower.test.ts
```

Expected: FAIL — `Plantower` module not found.

- [ ] **Step 3: Implement Plantower class**

Create `drivers/plantower/src/Plantower.ts`:

```ts
import { Device, type Transport } from '@serialpilot/driver-kit'
import { FrameParser } from './FrameParser.ts'
import { parseFrame } from './parseFrame.ts'
import type { ParseError } from './types.ts'

export interface PlantowerOptions {
  transport: Transport
}

export class Plantower extends Device {
  #parser = new FrameParser()
  #processing = false

  constructor(opts: PlantowerOptions) {
    super(opts.transport)
    this.on('data', this.#onData)
  }

  async start(): Promise<void> {
    this.#processing = true
  }

  async stop(): Promise<void> {
    this.#processing = false
    this.#parser.clear()
  }

  #onData = (chunk: Buffer) => {
    if (!this.#processing) return
    const frames = this.#parser.push(chunk)
    for (const frame of frames) {
      const r = parseFrame(frame)
      if (!r.ok) {
        this.emit('parse-error', r.error as ParseError)
        continue
      }
      if (r.kind === 'full') this.emit('reading', r.data)
      if (r.kind === 'compact') this.emit('reading-compact', r.data)
      this.emit('reading-raw', r.raw)
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx mocha drivers/plantower/src/Plantower.test.ts
```

Expected: all 10 tests pass.

- [ ] **Step 5: Commit**

```bash
git add drivers/plantower/src/Plantower.ts drivers/plantower/src/Plantower.test.ts
git commit -m "feat(driver-plantower): Plantower class with start/stop and event emission"
```

---

## Task 5: Barrel exports

**Files:**
- Create: `drivers/plantower/src/index.ts`

- [ ] **Step 1: Create `drivers/plantower/src/index.ts`**

```ts
export { Plantower } from './Plantower.ts'
export type { PlantowerOptions } from './Plantower.ts'
export { FrameParser } from './FrameParser.ts'
export { parseFrame } from './parseFrame.ts'
export type {
  Reading,
  CompactReading,
  RawReading,
  ParseError,
  ParseResult,
} from './types.ts'
```

- [ ] **Step 2: Verify build and typecheck**

```bash
npm run build --workspace @serialpilot/driver-plantower && npm run typecheck
```

Expected: build and typecheck succeed.

- [ ] **Step 3: Commit**

```bash
git add drivers/plantower/src/index.ts
git commit -m "feat(driver-plantower): barrel exports"
```

---

## Task 6: README, CHANGELOG, changeset, and root README update

**Files:**
- Create: `drivers/plantower/README.md`
- Create: `drivers/plantower/CHANGELOG.md`
- Create: `.changeset/driver-plantower-0-1-0.md`
- Modify: `README.md` (driver table)

- [ ] **Step 1: Create `drivers/plantower/README.md`**

```md
# @serialpilot/driver-plantower

Plantower PM sensor driver for [SerialPilot](https://github.com/serialpilot/serialpilot). Reads particulate matter data from PMS5003, PMS1003, and PMS3003 sensors.

Active mode only — the sensor sends readings automatically every ~1 s; the driver listens, frames, parses, and emits typed events. No write API in v0.1.

## Install

```sh
npm install serialpilot @serialpilot/driver-plantower
```

## Quick start

```ts
import { SerialPilot } from 'serialpilot'
import { Plantower } from '@serialpilot/driver-plantower'

const port = new SerialPilot({ path: '/dev/ttyUSB0', baudRate: 9600 })
const sensor = new Plantower({ transport: port })

sensor.on('reading', r => {
  console.log(`PM2.5: ${r.pm2_5} μg/m³, PM10: ${r.pm10} μg/m³`)
})
sensor.on('reading-compact', r => {
  console.log(`PMS3003 — PM2.5: ${r.pm2_5} μg/m³`)
})
sensor.on('parse-error', e => console.warn('bad frame:', e.reason))

await sensor.open()
await sensor.start()

// later: await sensor.stop(); await sensor.close()
```

## Events

| Event | Payload | Notes |
| --- | --- | --- |
| `'reading'` | `Reading` | PMS5003 / PMS1003 13-field frame |
| `'reading-compact'` | `CompactReading` | PMS3003 7-field frame (no atmospheric, no particle counts) |
| `'reading-raw'` | `RawReading` | Every valid frame, regardless of model |
| `'parse-error'` | `ParseError` | Bad start bytes, length mismatch, failed checksum |
| Inherited | `'open' \| 'close' \| 'state' \| 'error' \| 'data'` | From `Device` |

## Limitations (v0.1)

- **Active mode only.** No passive-mode read/sleep/wake commands.
- **PMS5003 and PMS1003 are indistinguishable on the wire.** Both produce 32-byte frames with the same field layout. `RawReading.model` defaults to `'PMS5003'` for 32-byte frames.
- **No PMS5003ST support.** That variant adds an HCHO field; deferred.
- **No inter-frame timing.** Frames are detected by start bytes + length, which is reliable for single-sensor active mode.

## License

MIT
```

- [ ] **Step 2: Create `drivers/plantower/CHANGELOG.md`**

```md
# @serialpilot/driver-plantower

## 0.1.0

### Minor Changes

- Initial release. Plantower PM sensor driver for PMS5003, PMS1003, and PMS3003. Active mode only — the sensor transmits autonomously and the driver emits typed `reading` / `reading-compact` / `reading-raw` events. Frame detection by start bytes + length header with checksum validation. No write API in v0.1.
```

- [ ] **Step 3: Create `.changeset/driver-plantower-0-1-0.md`**

```md
---
'@serialpilot/driver-plantower': minor
---

Initial release. Plantower PM sensor driver for PMS5003, PMS1003, PMS3003. Active mode, framed readings with checksum validation, typed events. No passive-mode commands in v0.1.
```

- [ ] **Step 4: Update root README driver table**

Add a row to the table in `README.md` for `@serialpilot/driver-plantower`. Also update the driver-kit version from 0.4.0 to 0.5.0 and update the package count from "six" to "seven". The new table row:

```md
| [`@serialpilot/driver-plantower`](./drivers/plantower/) | 0.1.0 | Plantower PM sensor — PMS5003/PMS1003/PMS3003 particulate matter readings |
```

Change "six packages" to "seven packages" and update the driver-kit version from 0.4.0 to 0.5.0.

- [ ] **Step 5: Commit**

```bash
git add drivers/plantower/README.md drivers/plantower/CHANGELOG.md .changeset/driver-plantower-0-1-0.md README.md
git commit -m "docs: add Plantower driver README, CHANGELOG, changeset, and root table"
```

---

## Task 7: Whole-repo verification

- [ ] **Step 1: Run full verification**

```bash
npm run lint && npm run typecheck && npm run build && npm test
```

Expected: all existing tests pass + ~26 new Plantower tests (9 FrameParser + 7 parseFrame + 10 Plantower). Lint and typecheck clean.

If lint issues: run `npm run lint -- --fix`.

- [ ] **Step 2: Commit any fixes (if needed)**

```bash
git add -A && git commit -m "fix: address Plantower driver verification issues"
```

---

## Task 8: Final review + merge

- [ ] **Step 1: Review all commits**

```bash
git log --oneline main..HEAD
```

Holistic review: check that all files are present, tests pass, coverage ≥ 90% on Plantower source files, README is accurate.

- [ ] **Step 2: Merge to main**

```bash
git checkout main && git merge --no-ff feat/driver-plantower
```

- [ ] **Step 3: Verify merge with full test run**

```bash
npm test
```

Expected: all tests pass (existing + new Plantower tests).

---

## Self-review

**Spec coverage:** Every section of the spec maps to a task. §3 layout → Task 1 skeleton + Tasks 2-4 internal modules. §4 public API → Task 4 Plantower class. §5 internals (FrameParser, parseFrame) → Tasks 2-3. §6 error handling → Task 4 parse-error handling. §7 testing → Tasks 2-4 test files. §8 release → Tasks 5-6. ✓

**Placeholder scan:** No TBDs, TODOs, or "implement later" in any task. All test code and implementation code is complete. ✓

**Type consistency:** `ParseResult` tagged union with `kind: 'full' | 'compact'` used consistently in `parseFrame.ts`, `Plantower.ts`, and `Plantower.test.ts`. `Reading` has 12 fields (pm1_0Cf1 through particles10), `CompactReading` has 6 fields. Frame length values: 28 for full, 20 for compact. ✓

**No contradictions:** The spec says "PMS5003/PMS1003 produce 32-byte frames (13 data words)" — 13 words × 2 bytes/word + 2 checksum bytes + 2 start bytes + 2 length bytes = 32. frameLength header = 28 (13 words × 2 + 2 checksum = 28). Total bytes = 4 + 28 = 32. Consistent. ✓