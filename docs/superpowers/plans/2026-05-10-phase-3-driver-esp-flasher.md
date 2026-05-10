# Phase 3 — `@serialpilot/driver-esp-flasher` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@serialpilot/driver-esp-flasher` v0.1.0 — a depth-first ESP32/ESP8266/ESP32-S3 ROM-bootloader flasher. SLIP-framed binary protocol, request-response queue, DTR/RTS reset dance, sync, chip detection by magic register, erase, write with `'progress'` events, soft reboot. Mock-tested against `MockTransport` extended with `setSignals()`. Plus a small `driver-kit` upgrade (Transport.setSignals + MockTransport recording) bumped to **0.3.0**.

**Architecture:** `EspFlasher extends Device`. Outbound bytes are SLIP-encoded and written via `transport.write()`. Inbound bytes pipe through a stateful `SlipDecoder` Transform that emits whole frames; each frame is parsed by `protocol.ts` into a typed `Response` object and resolves the head of an internal `BinaryCommandQueue`. Reset dance toggles `transport.setSignals({dtr, rts})` if available; if not, throws with a clear "transport does not support setSignals" error. `flash()` chunks the firmware into 1024-byte blocks and emits `'progress'` after each ACKed `FLASH_DATA`.

**Tech Stack:** TypeScript strict · `@serialpilot/driver-kit@0.3.0` (workspace) · mocha + chai + nyc + tsx — same toolchain.

**Repo state at start:** `main` at `aa128fd` (Phase 2 merge). Working tree clean apart from a pre-existing unstaged root `README.md` change — DO NOT touch it.

---

## File Structure

```
serialpilot-drivers/
├── packages/driver-kit/
│   ├── src/Transport.ts              # +setSignals?(opts) optional method
│   ├── src/MockTransport.ts          # +setSignals() that records to .signalsLog
│   ├── src/MockTransport.test.ts     # +tests for setSignals + signalsLog
│   ├── package.json                  # 0.2.0 → 0.3.0
│   └── README.md                     # +mention setSignals
├── drivers/esp-flasher/
│   ├── src/
│   │   ├── index.ts
│   │   ├── EspFlasher.ts
│   │   ├── EspFlasher.test.ts
│   │   ├── slip.ts                   # SLIP encode + stateful SlipDecoder
│   │   ├── slip.test.ts
│   │   ├── frames.ts                 # ESP ROM command frame encode/decode
│   │   ├── frames.test.ts
│   │   ├── chips.ts                  # magic register → chip name
│   │   ├── chips.test.ts
│   │   ├── BinaryCommandQueue.ts     # promise queue keyed by opcode
│   │   ├── BinaryCommandQueue.test.ts
│   │   └── types.ts
│   ├── package.json
│   ├── tsconfig.json
│   ├── README.md
│   └── CHANGELOG.md
└── .changeset/
    └── *.md                           # driver-kit 0.3.0 + driver-esp-flasher 0.1.0
```

**File responsibilities:**
- `slip.ts` — `slipEncode(data: Buffer): Buffer` plus `class SlipDecoder { push(chunk: Buffer): Buffer[]; clear(): void }`. END=0xC0, ESC=0xDB, ESC_END=0xDC, ESC_ESC=0xDD. Two leading END bytes (slip+esp variant: outbound starts with two END markers; inbound is whatever — frames are content between any two END markers).
- `frames.ts` — `encodeRequest(opcode, data, checksum?)` + `parseResponse(frame)` returning `{opcode, length, value, data, status}`. ESP ROM header layout: `[direction(0/1), opcode, lenLE16, checksumLE32]` + data. Response status is last 2 bytes of data (`[ok=0/fail=1, errCode]`).
- `chips.ts` — magic register map for ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6.
- `BinaryCommandQueue.ts` — same shape as GRBL's CommandQueue but keyed by opcode (resolves with `Response` instead of `void`). Mirrors the GRBL pattern; will be promoted to driver-kit in Phase 4 once we have two binary-protocol drivers.
- `EspFlasher.ts` — Device subclass; constructor wires `'data'` → `SlipDecoder` → `parseResponse` → `BinaryCommandQueue`. Public methods.

---

## Task 1: `driver-kit` 0.3.0 — extend Transport with optional `setSignals`

**Files:** Modify `packages/driver-kit/src/Transport.ts`, `packages/driver-kit/src/MockTransport.ts`, `packages/driver-kit/src/MockTransport.test.ts`, `packages/driver-kit/README.md`. Create `.changeset/driver-kit-0-3-0.md`.

The DTR/RTS reset dance needs to toggle modem control signals. We extend `Transport` with an **optional** `setSignals` method so existing implementations don't need to provide it; drivers that need it check at runtime.

- [ ] **Step 1.1 — Append to `packages/driver-kit/src/Transport.ts`** (keep all existing fields, add this method to the interface body):

```ts
  /**
   * Set modem control signals on the underlying serial port.
   * Optional — transports that aren't backed by a real serial port may omit it.
   * Drivers that need it should check `typeof transport.setSignals === 'function'` first.
   */
  setSignals?(opts: { dtr?: boolean, rts?: boolean }): Promise<void>
```

- [ ] **Step 1.2 — Append to `packages/driver-kit/src/MockTransport.ts`** (add inside the class):

```ts
  readonly signalsLog: { dtr?: boolean, rts?: boolean }[] = []

  async setSignals(opts: { dtr?: boolean, rts?: boolean }): Promise<void> {
    this.signalsLog.push({ ...opts })
  }
```

- [ ] **Step 1.3 — Add tests to `packages/driver-kit/src/MockTransport.test.ts`** (inside the existing `describe('MockTransport', () => { … })`):

```ts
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
```

- [ ] **Step 1.4 — Update `packages/driver-kit/README.md`** "What's exported" — add a bullet:

```
- Optional `Transport.setSignals({dtr, rts})` for modem control. `MockTransport` records all calls to `signalsLog`.
```

- [ ] **Step 1.5 — Bump `packages/driver-kit/package.json` from `"version": "0.2.0"` to `"version": "0.3.0"`.**

- [ ] **Step 1.6 — Append to `packages/driver-kit/CHANGELOG.md`**:

```markdown
## 0.3.0

### Minor Changes

- `Transport` interface gains optional `setSignals({dtr, rts})` for DTR/RTS modem control.
- `MockTransport` records all `setSignals` calls to a public `signalsLog` array.
```

- [ ] **Step 1.7 — Create `.changeset/driver-kit-0-3-0.md`**:

```markdown
---
'@serialpilot/driver-kit': minor
---

`Transport.setSignals({dtr, rts})` optional method for DTR/RTS modem control. `MockTransport.signalsLog` records calls for testability.
```

- [ ] **Step 1.8 — Verify**

```bash
cd packages/driver-kit && npx tsc --noEmit && cd ../..
npm run lint
npx mocha packages/driver-kit/src/*.test.ts
```
Expected: typecheck ok, lint clean, 23 tests passing (the previous 21 + the 2 new).

- [ ] **Step 1.9 — Build driver-kit dist**

```bash
cd packages/driver-kit && npm run build && cd ../..
```

- [ ] **Step 1.10 — Commit**

```bash
git add packages/driver-kit/ .changeset/driver-kit-0-3-0.md
git commit -m "feat(driver-kit): Transport.setSignals + MockTransport.signalsLog (0.3.0)"
```

---

## Task 2: Scaffold `@serialpilot/driver-esp-flasher`

**Files:** Create `drivers/esp-flasher/package.json`, `tsconfig.json`, `README.md`, `CHANGELOG.md`, `src/index.ts`.

- [ ] **Step 2.1 — `drivers/esp-flasher/package.json`**

```json
{
  "name": "@serialpilot/driver-esp-flasher",
  "version": "0.1.0",
  "description": "ESP32/ESP8266 ROM-bootloader flasher for serialpilot — SLIP-framed binary protocol, sync, chip detect, erase, flash with progress, soft reboot.",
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
    "directory": "drivers/esp-flasher"
  },
  "publishConfig": { "access": "public" },
  "keywords": ["serialpilot", "driver", "esp32", "esp8266", "flasher", "rom-bootloader", "slip"]
}
```

- [ ] **Step 2.2 — `drivers/esp-flasher/tsconfig.json`**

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

- [ ] **Step 2.3 — `drivers/esp-flasher/README.md`**

````markdown
# @serialpilot/driver-esp-flasher

ESP32 / ESP8266 / ESP32-S3 ROM-bootloader flasher for [SerialPilot](https://github.com/serialpilot/serialpilot).

SLIP-framed binary protocol over serial. Drives the DTR/RTS reset dance to enter the bootloader, syncs, detects the chip variant by magic register, optionally erases flash, writes firmware in 1024-byte blocks with `'progress'` events, and resets the chip into application mode.

## Install

```sh
npm install serialpilot @serialpilot/driver-esp-flasher
```

## Quick start

```ts
import { readFile } from 'node:fs/promises'
import { SerialPilot } from 'serialpilot'
import { EspFlasher } from '@serialpilot/driver-esp-flasher'

const port = new SerialPilot({ path: '/dev/ttyUSB0', baudRate: 115200 })
const esp = new EspFlasher({ transport: port })

await esp.open()
await esp.enterBootloader()
await esp.sync()
const chip = await esp.chipDetect()
console.log('Chip:', chip.name)

const firmware = await readFile('app.bin')
esp.on('progress', p => process.stdout.write(`\r${p.written}/${p.total} bytes`))

await esp.flash({ offset: 0x10000, data: firmware })
await esp.reset()
await esp.close()
```

## Events

| Event | Payload | Notes |
| --- | --- | --- |
| `'progress'` | `{written, total}` | After each ACKed `FLASH_DATA` block |
| `'chip'` | `{name, magic}` | After `chipDetect()` resolves |
| `'error'` | `Error` | Inherited from `Device`; transport errors |
| Inherited | `'open' \| 'close' \| 'state' \| 'data'` | From `Device` |

## Limitations (v0.1)

- Stub-loader stage not implemented. v0.1 talks directly to the ROM bootloader, which is slower than esptool.py's stub but simpler.
- No flash compression. `data` passed to `flash()` is sent as-is.
- DTR/RTS sequence assumes the standard "Auto Reset" wiring (RTS→EN, DTR→GPIO0). Boards with inverted or non-standard wiring may need a manual entry into bootloader.
- 115200 baud only. No baud-rate handshake.

## License

MIT
````

- [ ] **Step 2.4 — `drivers/esp-flasher/CHANGELOG.md`**

```markdown
# @serialpilot/driver-esp-flasher

## 0.1.0

### Minor Changes

- Initial release. SLIP framing, ESP ROM protocol (SYNC, READ_REG, FLASH_BEGIN/DATA/END), chip detection (ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6), DTR/RTS bootloader entry, progress-streaming flash, soft reset. Mock-tested against `MockTransport`.
```

- [ ] **Step 2.5 — `drivers/esp-flasher/src/index.ts`**

```ts
export {}
```

- [ ] **Step 2.6 — Refresh workspaces**

```bash
npm install
ls -la node_modules/@serialpilot/
```
Expected: 4 symlinks — driver-kit, driver-gps, driver-grbl, driver-esp-flasher.

- [ ] **Step 2.7 — Commit**

```bash
git add drivers/esp-flasher/ package-lock.json
git commit -m "feat(driver-esp-flasher): scaffold package skeleton at v0.1.0"
```

---

## Task 3: SLIP encoder + decoder (TDD)

**Files:** Create `drivers/esp-flasher/src/slip.ts`, `drivers/esp-flasher/src/slip.test.ts`.

SLIP framing per RFC 1055:
- `END = 0xC0` delimits frames
- `ESC = 0xDB` escapes
- `ESC_END = 0xDC` (when 0xC0 appears in data)
- `ESC_ESC = 0xDD` (when 0xDB appears in data)

ESP variant: outbound frames are wrapped `[END, ...escaped data, END]`. Inbound: bytes between two END markers, with un-escape applied. Empty frames (back-to-back END) are dropped.

- [ ] **Step 3.1 — `slip.test.ts`**

```ts
import { expect } from 'chai'
import { slipEncode, SlipDecoder } from './slip.ts'

describe('slip', () => {
  describe('slipEncode', () => {
    it('wraps a simple payload with END markers', () => {
      const out = slipEncode(Buffer.from([0x01, 0x02, 0x03]))
      expect([...out]).to.deep.equal([0xC0, 0x01, 0x02, 0x03, 0xC0])
    })

    it('escapes 0xC0 as ESC + ESC_END', () => {
      const out = slipEncode(Buffer.from([0xC0]))
      expect([...out]).to.deep.equal([0xC0, 0xDB, 0xDC, 0xC0])
    })

    it('escapes 0xDB as ESC + ESC_ESC', () => {
      const out = slipEncode(Buffer.from([0xDB]))
      expect([...out]).to.deep.equal([0xC0, 0xDB, 0xDD, 0xC0])
    })

    it('handles empty data (zero-length frame)', () => {
      const out = slipEncode(Buffer.from([]))
      expect([...out]).to.deep.equal([0xC0, 0xC0])
    })
  })

  describe('SlipDecoder', () => {
    it('emits a single complete frame', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0x01, 0x02, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x01, 0x02])
    })

    it('handles ESC + ESC_END → 0xC0', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xDB, 0xDC, 0x99, 0xC0]))
      expect([...frames[0]]).to.deep.equal([0xC0, 0x99])
    })

    it('handles ESC + ESC_ESC → 0xDB', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xDB, 0xDD, 0xC0]))
      expect([...frames[0]]).to.deep.equal([0xDB])
    })

    it('joins frames split across pushes', () => {
      const d = new SlipDecoder()
      expect(d.push(Buffer.from([0xC0, 0x01]))).to.deep.equal([])
      expect(d.push(Buffer.from([0x02, 0xC0]))).to.have.length(1)
    })

    it('drops empty frames (back-to-back END)', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0xC0, 0xC0, 0x01, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x01])
    })

    it('multiple frames in one chunk', () => {
      const d = new SlipDecoder()
      const frames = d.push(Buffer.from([0xC0, 0x01, 0xC0, 0xC0, 0x02, 0xC0]))
      expect(frames).to.have.length(2)
      expect([...frames[0]]).to.deep.equal([0x01])
      expect([...frames[1]]).to.deep.equal([0x02])
    })

    it('clear() drops in-progress frame', () => {
      const d = new SlipDecoder()
      d.push(Buffer.from([0xC0, 0x01, 0x02]))
      d.clear()
      const frames = d.push(Buffer.from([0xC0, 0x99, 0xC0]))
      expect(frames).to.have.length(1)
      expect([...frames[0]]).to.deep.equal([0x99])
    })
  })
})
```

- [ ] **Step 3.2 — Run, verify FAIL**

```bash
npx mocha drivers/esp-flasher/src/slip.test.ts
```

- [ ] **Step 3.3 — `slip.ts`**

```ts
const END = 0xC0
const ESC = 0xDB
const ESC_END = 0xDC
const ESC_ESC = 0xDD

export function slipEncode(data: Buffer): Buffer {
  const out: number[] = [END]
  for (const b of data) {
    if (b === END) {
      out.push(ESC, ESC_END)
    } else if (b === ESC) {
      out.push(ESC, ESC_ESC)
    } else {
      out.push(b)
    }
  }
  out.push(END)
  return Buffer.from(out)
}

export class SlipDecoder {
  #buf: number[] = []
  #inFrame = false
  #escape = false

  push(chunk: Buffer): Buffer[] {
    const frames: Buffer[] = []
    for (const b of chunk) {
      if (this.#escape) {
        if (b === ESC_END) this.#buf.push(END)
        else if (b === ESC_ESC) this.#buf.push(ESC)
        else this.#buf.push(b)
        this.#escape = false
      } else if (b === END) {
        if (this.#inFrame && this.#buf.length > 0) {
          frames.push(Buffer.from(this.#buf))
        }
        this.#buf = []
        this.#inFrame = true
      } else if (b === ESC) {
        this.#escape = true
      } else {
        if (this.#inFrame) this.#buf.push(b)
      }
    }
    return frames
  }

  clear(): void {
    this.#buf = []
    this.#inFrame = false
    this.#escape = false
  }
}
```

- [ ] **Step 3.4 — Verify PASS (12 tests)**

```bash
npx mocha drivers/esp-flasher/src/slip.test.ts
```

- [ ] **Step 3.5 — Commit**

```bash
git add drivers/esp-flasher/src/slip.ts drivers/esp-flasher/src/slip.test.ts
git commit -m "feat(driver-esp-flasher): SLIP encode + stateful decoder"
```

---

## Task 4: Shared types

**File:** Create `drivers/esp-flasher/src/types.ts`.

- [ ] **Step 4.1 — Create `types.ts`**

```ts
export const enum Opcode {
  FLASH_BEGIN = 0x02,
  FLASH_DATA = 0x03,
  FLASH_END = 0x04,
  SYNC = 0x08,
  READ_REG = 0x0A,
}

export interface Request {
  opcode: number
  data: Buffer
  checksum?: number
}

export interface Response {
  opcode: number
  length: number
  /** Value field (4 bytes LE). For READ_REG this is the register value. */
  value: number
  data: Buffer
  /** Status: 0 = success, non-zero = ROM failure code */
  status: number
}

export interface ChipInfo {
  name: string
  magic: number
}

export interface Progress {
  written: number
  total: number
}

export interface FlashParams {
  offset: number
  data: Buffer
  /** Block size, default 1024 bytes. */
  blockSize?: number
  onProgress?: (p: Progress) => void
}
```

- [ ] **Step 4.2 — Typecheck + commit**

```bash
cd drivers/esp-flasher && npx tsc --noEmit && cd ../..
git add drivers/esp-flasher/src/types.ts
git commit -m "feat(driver-esp-flasher): shared types"
```

---

## Task 5: ESP ROM frame encode + decode (TDD)

**Files:** Create `drivers/esp-flasher/src/frames.ts`, `drivers/esp-flasher/src/frames.test.ts`.

ESP ROM frame layout (after SLIP unwrap):
```
Request:  [0x00, opcode, lenLE16, checksumLE32, ...data]   (8-byte header)
Response: [0x01, opcode, lenLE16, valueLE32,    ...data]   (8-byte header)
                                                            (last 2 bytes of data = status/errorCode)
```

- [ ] **Step 5.1 — `frames.test.ts`**

```ts
import { expect } from 'chai'
import { encodeRequest, parseResponse, dataChecksum } from './frames.ts'
import { Opcode } from './types.ts'

describe('frames', () => {
  describe('encodeRequest', () => {
    it('encodes a SYNC request with empty data and zero checksum', () => {
      const out = encodeRequest(Opcode.SYNC, Buffer.alloc(0))
      // direction(1) opcode(1) len(2 LE) checksum(4 LE) = 8 bytes header
      expect(out.length).to.equal(8)
      expect(out[0]).to.equal(0x00)
      expect(out[1]).to.equal(0x08)
      expect(out.readUInt16LE(2)).to.equal(0)
      expect(out.readUInt32LE(4)).to.equal(0)
    })

    it('includes data after the header', () => {
      const data = Buffer.from([0xAA, 0xBB, 0xCC])
      const out = encodeRequest(Opcode.READ_REG, data)
      expect(out.length).to.equal(8 + 3)
      expect(out.readUInt16LE(2)).to.equal(3)
      expect([...out.slice(8)]).to.deep.equal([0xAA, 0xBB, 0xCC])
    })

    it('places provided checksum into the header', () => {
      const data = Buffer.from([0xDE, 0xAD, 0xBE, 0xEF])
      const out = encodeRequest(Opcode.FLASH_DATA, data, 0x12345678)
      expect(out.readUInt32LE(4)).to.equal(0x12345678)
    })
  })

  describe('dataChecksum', () => {
    it('starts from seed 0xEF and XORs each byte', () => {
      // 0xEF XOR 0x01 = 0xEE
      expect(dataChecksum(Buffer.from([0x01]))).to.equal(0xEE)
    })
    it('handles empty data', () => {
      expect(dataChecksum(Buffer.from([]))).to.equal(0xEF)
    })
    it('XORs over multiple bytes', () => {
      // 0xEF ^ 0x01 ^ 0x02 ^ 0x04 = 0xEA
      expect(dataChecksum(Buffer.from([0x01, 0x02, 0x04]))).to.equal(0xEA)
    })
  })

  describe('parseResponse', () => {
    it('parses a successful SYNC response', () => {
      // direction=1, op=8, len=2, value=0, data=[0,0] (status=success)
      const buf = Buffer.from([0x01, 0x08, 0x02, 0x00, 0,0,0,0, 0x00, 0x00])
      const r = parseResponse(buf)
      expect(r).to.not.be.null
      expect(r!.opcode).to.equal(0x08)
      expect(r!.length).to.equal(2)
      expect(r!.value).to.equal(0)
      expect(r!.status).to.equal(0)
    })

    it('parses a READ_REG response with the value field populated', () => {
      // direction=1, op=0x0A, len=2, value=0x12345678, data=[0,0]
      const buf = Buffer.from([0x01, 0x0A, 0x02, 0x00, 0x78, 0x56, 0x34, 0x12, 0x00, 0x00])
      const r = parseResponse(buf)
      expect(r!.opcode).to.equal(0x0A)
      expect(r!.value).to.equal(0x12345678)
      expect(r!.status).to.equal(0)
    })

    it('reports non-zero status from the data tail', () => {
      // Last byte of data == 0x05 (some failure code)
      const buf = Buffer.from([0x01, 0x08, 0x02, 0x00, 0,0,0,0, 0x01, 0x05])
      const r = parseResponse(buf)
      expect(r!.status).to.equal(0x05)
    })

    it('returns null on too-short frames', () => {
      expect(parseResponse(Buffer.from([0x01, 0x08]))).to.be.null
    })

    it('returns null when direction byte is not 0x01', () => {
      const buf = Buffer.from([0x00, 0x08, 0x02, 0x00, 0,0,0,0, 0,0])
      expect(parseResponse(buf)).to.be.null
    })

    it('returns null when len does not match the data tail size', () => {
      // declared len=4 but only 2 data bytes
      const buf = Buffer.from([0x01, 0x08, 0x04, 0x00, 0,0,0,0, 0x00, 0x00])
      expect(parseResponse(buf)).to.be.null
    })
  })
})
```

- [ ] **Step 5.2 — Run, verify FAIL**

- [ ] **Step 5.3 — `frames.ts`**

```ts
import type { Response } from './types.ts'

export function encodeRequest(opcode: number, data: Buffer, checksum: number = 0): Buffer {
  const out = Buffer.alloc(8 + data.length)
  out[0] = 0x00
  out[1] = opcode
  out.writeUInt16LE(data.length, 2)
  out.writeUInt32LE(checksum >>> 0, 4)
  data.copy(out, 8)
  return out
}

export function dataChecksum(data: Buffer): number {
  let cs = 0xEF
  for (const b of data) cs ^= b
  return cs
}

export function parseResponse(frame: Buffer): Response | null {
  if (frame.length < 10) return null
  if (frame[0] !== 0x01) return null
  const opcode = frame[1]
  const length = frame.readUInt16LE(2)
  const value = frame.readUInt32LE(4)
  const data = frame.slice(8)
  if (data.length !== length) return null
  // Status is encoded in the last 2 bytes: [okFlag, errCode]; we surface errCode (0 on success).
  if (data.length < 2) return null
  const status = data[data.length - 1]
  return { opcode, length, value, data, status }
}
```

- [ ] **Step 5.4 — Verify PASS (10)**

- [ ] **Step 5.5 — Commit**

```bash
git add drivers/esp-flasher/src/frames.ts drivers/esp-flasher/src/frames.test.ts
git commit -m "feat(driver-esp-flasher): ESP ROM frame encode/decode"
```

---

## Task 6: Chip detection map (TDD)

**Files:** Create `drivers/esp-flasher/src/chips.ts`, `drivers/esp-flasher/src/chips.test.ts`.

Magic register address `0x40001000` (UART registers DR; ESP ROM stores chip identifier here). Each chip family has a different magic value.

- [ ] **Step 6.1 — `chips.test.ts`**

```ts
import { expect } from 'chai'
import { CHIP_MAGIC_REG, identifyChip } from './chips.ts'

describe('chips', () => {
  it('exposes the magic register address', () => {
    expect(CHIP_MAGIC_REG).to.equal(0x40001000)
  })

  it('identifies ESP8266', () => {
    expect(identifyChip(0xFFF0C101)).to.deep.equal({ name: 'ESP8266', magic: 0xFFF0C101 })
  })

  it('identifies ESP32', () => {
    expect(identifyChip(0x00F01D83)).to.deep.equal({ name: 'ESP32', magic: 0x00F01D83 })
  })

  it('identifies ESP32-S2', () => {
    expect(identifyChip(0x000007C6)).to.deep.equal({ name: 'ESP32-S2', magic: 0x000007C6 })
  })

  it('identifies ESP32-S3', () => {
    expect(identifyChip(0x00000009)).to.deep.equal({ name: 'ESP32-S3', magic: 0x00000009 })
  })

  it('identifies ESP32-C3', () => {
    expect(identifyChip(0x6921506F)).to.deep.equal({ name: 'ESP32-C3', magic: 0x6921506F })
  })

  it('identifies ESP32-C6', () => {
    expect(identifyChip(0x2CE0806F)).to.deep.equal({ name: 'ESP32-C6', magic: 0x2CE0806F })
  })

  it('returns Unknown for unrecognized magic', () => {
    expect(identifyChip(0xDEADBEEF)).to.deep.equal({ name: 'Unknown', magic: 0xDEADBEEF })
  })
})
```

- [ ] **Step 6.2 — Run, verify FAIL**

- [ ] **Step 6.3 — `chips.ts`**

```ts
import type { ChipInfo } from './types.ts'

export const CHIP_MAGIC_REG = 0x40001000

const CHIPS: Record<number, string> = {
  0xFFF0C101: 'ESP8266',
  0x00F01D83: 'ESP32',
  0x000007C6: 'ESP32-S2',
  0x00000009: 'ESP32-S3',
  0x6921506F: 'ESP32-C3',
  0x2CE0806F: 'ESP32-C6',
}

export function identifyChip(magic: number): ChipInfo {
  return { name: CHIPS[magic >>> 0] ?? 'Unknown', magic: magic >>> 0 }
}
```

- [ ] **Step 6.4 — Verify PASS (8)**

- [ ] **Step 6.5 — Commit**

```bash
git add drivers/esp-flasher/src/chips.ts drivers/esp-flasher/src/chips.test.ts
git commit -m "feat(driver-esp-flasher): chip magic register identification"
```

---

## Task 7: BinaryCommandQueue (TDD)

**Files:** Create `drivers/esp-flasher/src/BinaryCommandQueue.ts`, `drivers/esp-flasher/src/BinaryCommandQueue.test.ts`.

Promise-based FIFO of binary requests. Each enqueued request stores its expected opcode and resolves with the next inbound `Response` whose `opcode` matches. If status != 0, rejects with an Error carrying `.status`. Supports timeout and cancelAll.

- [ ] **Step 7.1 — `BinaryCommandQueue.test.ts`**

```ts
import { expect } from 'chai'
import { BinaryCommandQueue } from './BinaryCommandQueue.ts'
import type { Response } from './types.ts'

const okResp = (opcode: number, value = 0, dataTail: number[] = [0, 0]): Response => ({
  opcode, length: dataTail.length, value, data: Buffer.from(dataTail), status: dataTail[dataTail.length - 1],
})

describe('BinaryCommandQueue', () => {
  it('writes and resolves with a matching response', async () => {
    const writes: Buffer[] = []
    const q = new BinaryCommandQueue({ write: async (b) => { writes.push(b) } })
    const p = q.enqueue(0x08, Buffer.from([1, 2]))
    await Promise.resolve()
    expect(writes).to.have.length(1)
    q.handleResponse(okResp(0x08))
    const r = await p
    expect(r.opcode).to.equal(0x08)
  })

  it('rejects when status is non-zero', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0))
    await Promise.resolve()
    q.handleResponse(okResp(0x08, 0, [0x01, 0x05]))
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.status).to.equal(0x05)
  })

  it('ignores responses with the wrong opcode', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0))
    await Promise.resolve()
    q.handleResponse(okResp(0x99))   // ignored
    q.handleResponse(okResp(0x08))   // resolves
    await p
  })

  it('serializes — second request waits for first', async () => {
    const writes: Buffer[] = []
    const q = new BinaryCommandQueue({ write: async (b) => { writes.push(b) } })
    const p1 = q.enqueue(0x08, Buffer.from([1]))
    const p2 = q.enqueue(0x0A, Buffer.from([2]))
    await Promise.resolve()
    expect(writes).to.have.length(1)
    q.handleResponse(okResp(0x08))
    await p1
    await Promise.resolve()
    expect(writes).to.have.length(2)
    q.handleResponse(okResp(0x0A))
    await p2
  })

  it('rejects on timeout', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p = q.enqueue(0x08, Buffer.alloc(0), { timeoutMs: 20 })
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected.message).to.match(/timeout/i)
  })

  it('cancelAll() rejects pending', async () => {
    const q = new BinaryCommandQueue({ write: async () => {} })
    const p1 = q.enqueue(0x08, Buffer.alloc(0))
    const p2 = q.enqueue(0x0A, Buffer.alloc(0))
    q.cancelAll('reset')
    let r1: any, r2: any
    try { await p1 } catch (e) { r1 = e }
    try { await p2 } catch (e) { r2 = e }
    expect(r1.message).to.match(/reset/i)
    expect(r2).to.be.instanceOf(Error)
  })
})
```

- [ ] **Step 7.2 — Run, verify FAIL**

- [ ] **Step 7.3 — `BinaryCommandQueue.ts`**

```ts
import type { Response } from './types.ts'

export interface BinaryCommandQueueOptions {
  write: (frame: Buffer) => Promise<void>
}

export interface EnqueueOptions {
  timeoutMs?: number
}

interface PendingItem {
  opcode: number
  frame: Buffer
  resolve: (r: Response) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout | null
}

export class BinaryCommandQueue {
  #write: (frame: Buffer) => Promise<void>
  #pending: PendingItem[] = []
  #inFlight: PendingItem | null = null

  constructor(opts: BinaryCommandQueueOptions) {
    this.#write = opts.write
  }

  enqueue(opcode: number, frame: Buffer, opts: EnqueueOptions = {}): Promise<Response> {
    return new Promise<Response>((resolve, reject) => {
      const item: PendingItem = { opcode, frame, resolve, reject, timer: null }
      if (opts.timeoutMs !== undefined) {
        item.timer = setTimeout(() => {
          if (this.#inFlight === item) {
            this.#inFlight = null
            item.reject(new Error(`Command timeout after ${opts.timeoutMs}ms (opcode 0x${opcode.toString(16)})`))
            this.#pump()
          }
        }, opts.timeoutMs)
      }
      this.#pending.push(item)
      this.#pump()
    })
  }

  handleResponse(r: Response): void {
    if (!this.#inFlight) return
    if (this.#inFlight.opcode !== r.opcode) return  // ignore mismatched opcode (e.g. spontaneous frames)
    const item = this.#inFlight
    this.#inFlight = null
    if (item.timer) clearTimeout(item.timer)
    if (r.status !== 0) {
      const err = Object.assign(new Error(`ESP ROM error (opcode 0x${r.opcode.toString(16)} status 0x${r.status.toString(16)})`), { status: r.status })
      item.reject(err)
    } else {
      item.resolve(r)
    }
    this.#pump()
  }

  cancelAll(reason: string): void {
    const err = new Error(reason)
    if (this.#inFlight) {
      if (this.#inFlight.timer) clearTimeout(this.#inFlight.timer)
      this.#inFlight.reject(err)
      this.#inFlight = null
    }
    for (const item of this.#pending) item.reject(err)
    this.#pending = []
  }

  #pump(): void {
    if (this.#inFlight || this.#pending.length === 0) return
    const item = this.#pending.shift()!
    this.#inFlight = item
    this.#write(item.frame).catch(err => {
      if (this.#inFlight === item) {
        this.#inFlight = null
        if (item.timer) clearTimeout(item.timer)
        item.reject(err instanceof Error ? err : new Error(String(err)))
        this.#pump()
      }
    })
  }
}
```

- [ ] **Step 7.4 — Verify PASS (6)**

If timeout test is timing-flaky, bump test's timeoutMs to 50ms.

- [ ] **Step 7.5 — Commit**

```bash
git add drivers/esp-flasher/src/BinaryCommandQueue.ts drivers/esp-flasher/src/BinaryCommandQueue.test.ts
git commit -m "feat(driver-esp-flasher): BinaryCommandQueue keyed by opcode"
```

---

## Task 8: EspFlasher class (TDD)

**Files:** Create `drivers/esp-flasher/src/EspFlasher.ts`, `drivers/esp-flasher/src/EspFlasher.test.ts`.

This is the keystone. Wires SLIP decoder → frame parse → BinaryCommandQueue. Implements all public methods.

- [ ] **Step 8.1 — `EspFlasher.test.ts`**

```ts
import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { EspFlasher } from './EspFlasher.ts'
import { slipEncode } from './slip.ts'
import { encodeRequest } from './frames.ts'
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
    // Classic auto-reset: assert reset (RTS=true), set GPIO0 low (DTR=true), wait, release reset, release GPIO0.
    expect(t.signalsLog.length).to.be.at.least(3)
  })

  it('enterBootloader() throws if transport has no setSignals', async () => {
    const t = new MockTransport()
    // Remove setSignals to simulate a transport without it.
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
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(1)
    // Inject the response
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
    await new Promise(r => setTimeout(r, 5))
    // ROM responds with magic=0x00F01D83 (ESP32) in the value field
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
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_BEGIN))
    await p
  })

  it('flash() chunks data into blocks and emits progress per ack', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const data = Buffer.alloc(2500)  // 3 blocks at 1024 each (1024 + 1024 + 452)
    for (let i = 0; i < data.length; i++) data[i] = i & 0xFF
    const progresses: any[] = []
    f.on('progress', p => progresses.push(p))
    const p = f.flash({ offset: 0x10000, data })

    // ack FLASH_BEGIN
    await new Promise(r => setTimeout(r, 10))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_BEGIN))

    // ack each FLASH_DATA (3 blocks)
    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 10))
      t.inject(respFrame(Opcode.FLASH_DATA))
    }

    // ack FLASH_END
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
    await new Promise(r => setTimeout(r, 5))
    expect(t.writeLog.length).to.equal(1)
    t.inject(respFrame(Opcode.FLASH_END))
    await p
  })

  it('close() rejects pending commands', async () => {
    const t = new MockTransport()
    const f = new EspFlasher({ transport: t })
    await f.open()
    const p = f.sync()
    await new Promise(r => setTimeout(r, 5))
    await f.close()
    let rejected: any
    try { await p } catch (e) { rejected = e }
    expect(rejected).to.be.instanceOf(Error)
    expect(rejected.message).to.match(/closed/i)
  })
})
```

- [ ] **Step 8.2 — Run, verify FAIL**

- [ ] **Step 8.3 — `EspFlasher.ts`**

```ts
import { Device, type Transport } from '@serialpilot/driver-kit'
import { slipEncode, SlipDecoder } from './slip.ts'
import { encodeRequest, parseResponse, dataChecksum } from './frames.ts'
import { BinaryCommandQueue } from './BinaryCommandQueue.ts'
import { CHIP_MAGIC_REG, identifyChip } from './chips.ts'
import { Opcode } from './types.ts'
import type { ChipInfo, FlashParams } from './types.ts'

export interface EspFlasherOptions {
  transport: Transport
  /** Default 1024. */
  blockSize?: number
}

export class EspFlasher extends Device {
  #decoder = new SlipDecoder()
  #queue: BinaryCommandQueue
  #blockSize: number

  constructor(opts: EspFlasherOptions) {
    super(opts.transport)
    this.#blockSize = opts.blockSize ?? 1024
    this.#queue = new BinaryCommandQueue({
      write: frame => this.transport.write(slipEncode(frame)),
    })
    this.on('data', this.#onData)
  }

  async enterBootloader(): Promise<void> {
    if (typeof this.transport.setSignals !== 'function') {
      throw new Error('transport does not support setSignals; cannot drive DTR/RTS')
    }
    // Classic ESP auto-reset: assert reset, set GPIO0 low, release reset, then release GPIO0.
    await this.transport.setSignals({ rts: true, dtr: false })   // chip held in reset
    await new Promise(r => setTimeout(r, 100))
    await this.transport.setSignals({ rts: false, dtr: true })   // release reset, GPIO0 low → bootloader
    await new Promise(r => setTimeout(r, 50))
    await this.transport.setSignals({ dtr: false })              // release GPIO0
  }

  async sync(): Promise<void> {
    const data = Buffer.concat([
      Buffer.from([0x07, 0x07, 0x12, 0x20]),
      Buffer.alloc(32, 0x55),
    ])
    const frame = encodeRequest(Opcode.SYNC, data)
    await this.#queue.enqueue(Opcode.SYNC, frame, { timeoutMs: 1000 })
  }

  async chipDetect(): Promise<ChipInfo> {
    const data = Buffer.alloc(4)
    data.writeUInt32LE(CHIP_MAGIC_REG >>> 0, 0)
    const frame = encodeRequest(Opcode.READ_REG, data)
    const r = await this.#queue.enqueue(Opcode.READ_REG, frame, { timeoutMs: 1000 })
    const chip = identifyChip(r.value)
    this.emit('chip', chip)
    return chip
  }

  async eraseFlash(): Promise<void> {
    // FLASH_BEGIN with size=0 erases the whole flash on ESP32.
    const data = Buffer.alloc(16)
    data.writeUInt32LE(0, 0)         // size
    data.writeUInt32LE(0, 4)         // numBlocks
    data.writeUInt32LE(this.#blockSize, 8)
    data.writeUInt32LE(0, 12)        // offset
    const frame = encodeRequest(Opcode.FLASH_BEGIN, data)
    await this.#queue.enqueue(Opcode.FLASH_BEGIN, frame, { timeoutMs: 5000 })
  }

  async flash(params: FlashParams): Promise<void> {
    const blockSize = params.blockSize ?? this.#blockSize
    const total = params.data.length
    const numBlocks = Math.ceil(total / blockSize)

    // FLASH_BEGIN
    const beginData = Buffer.alloc(16)
    beginData.writeUInt32LE(total, 0)
    beginData.writeUInt32LE(numBlocks, 4)
    beginData.writeUInt32LE(blockSize, 8)
    beginData.writeUInt32LE(params.offset >>> 0, 12)
    await this.#queue.enqueue(Opcode.FLASH_BEGIN, encodeRequest(Opcode.FLASH_BEGIN, beginData), { timeoutMs: 5000 })

    // FLASH_DATA blocks
    let written = 0
    for (let i = 0; i < numBlocks; i++) {
      const start = i * blockSize
      const end = Math.min(start + blockSize, total)
      const block = params.data.slice(start, end)
      const padded = block.length === blockSize ? block : Buffer.concat([block, Buffer.alloc(blockSize - block.length, 0xFF)])
      const dataField = Buffer.alloc(16 + padded.length)
      dataField.writeUInt32LE(padded.length, 0)
      dataField.writeUInt32LE(i, 4)
      dataField.writeUInt32LE(0, 8)
      dataField.writeUInt32LE(0, 12)
      padded.copy(dataField, 16)
      const checksum = dataChecksum(padded)
      const frame = encodeRequest(Opcode.FLASH_DATA, dataField, checksum)
      await this.#queue.enqueue(Opcode.FLASH_DATA, frame, { timeoutMs: 3000 })
      written += end - start
      const progress = { written, total }
      this.emit('progress', progress)
      params.onProgress?.(progress)
    }

    // FLASH_END (no reboot)
    const endData = Buffer.alloc(4)
    endData.writeUInt32LE(0, 0)
    await this.#queue.enqueue(Opcode.FLASH_END, encodeRequest(Opcode.FLASH_END, endData), { timeoutMs: 1000 })
  }

  async reset(): Promise<void> {
    // FLASH_END with reboot=1 reboots into application.
    const endData = Buffer.alloc(4)
    endData.writeUInt32LE(1, 0)
    await this.#queue.enqueue(Opcode.FLASH_END, encodeRequest(Opcode.FLASH_END, endData), { timeoutMs: 1000 })
  }

  override async close(): Promise<void> {
    this.#queue.cancelAll('device closed')
    await super.close()
  }

  #onData = (chunk: Buffer) => {
    const frames = this.#decoder.push(chunk)
    for (const frame of frames) {
      const r = parseResponse(frame)
      if (!r) {
        this.emit('parse-error', { reason: 'invalid response frame', frame })
        continue
      }
      this.#queue.handleResponse(r)
    }
  }
}
```

- [ ] **Step 8.4 — Verify PASS (8)**

If timing-flaky, bump the `setTimeout(r, 5)` waits to `setTimeout(r, 20)`.

- [ ] **Step 8.5 — Commit**

```bash
git add drivers/esp-flasher/src/EspFlasher.ts drivers/esp-flasher/src/EspFlasher.test.ts
git commit -m "feat(driver-esp-flasher): EspFlasher with sync/chipDetect/eraseFlash/flash/reset"
```

---

## Task 9: Wire public exports

- [ ] **Step 9.1 — Replace `drivers/esp-flasher/src/index.ts`**

```ts
export { EspFlasher } from './EspFlasher.ts'
export type { EspFlasherOptions } from './EspFlasher.ts'
export { slipEncode, SlipDecoder } from './slip.ts'
export { encodeRequest, parseResponse, dataChecksum } from './frames.ts'
export { CHIP_MAGIC_REG, identifyChip } from './chips.ts'
export { Opcode } from './types.ts'
export type { Request, Response, ChipInfo, Progress, FlashParams } from './types.ts'
```

- [ ] **Step 9.2 — Typecheck + smoke-test**

```bash
cd drivers/esp-flasher && npx tsc --noEmit && cd ../..
node --import tsx --eval "import('./drivers/esp-flasher/src/index.ts').then(m => console.log(Object.keys(m).sort()))"
```
Expected: `[ 'CHIP_MAGIC_REG', 'EspFlasher', 'Opcode', 'SlipDecoder', 'dataChecksum', 'encodeRequest', 'identifyChip', 'parseResponse', 'slipEncode' ]`.

- [ ] **Step 9.3 — Commit**

```bash
git add drivers/esp-flasher/src/index.ts
git commit -m "feat(driver-esp-flasher): wire public exports"
```

---

## Task 10: Whole-repo verification

- [ ] **Step 10.1 — `npm run lint`** — auto-fix with `npm run format` if needed; investigate non-fixable.
- [ ] **Step 10.2 — `npm run typecheck`** — must succeed across all 4 workspaces.
- [ ] **Step 10.3 — `npm run build`** — verify dist/ in driver-esp-flasher has no `.test.js`.
- [ ] **Step 10.4 — `npm test`** — all tests green (Phase 0/1/2 totals + Phase 3). Aim for ≥ 90% line coverage on `drivers/esp-flasher/src/*.ts`.
- [ ] **Step 10.5 — Fix any regressions** — same authority: fix source, never weaken tests/types/lint.
- [ ] **Step 10.6 — Commit any fixups**

```bash
git add <files>
git commit -m "fix: address phase 3 verification issues"
```

---

## Task 11: Changeset for driver-esp-flasher@0.1.0

- [ ] **Step 11.1 — Create `.changeset/driver-esp-flasher-0-1-0.md`**

```markdown
---
'@serialpilot/driver-esp-flasher': minor
---

Initial release. ESP32/ESP8266 ROM-bootloader flasher — SLIP framing, SYNC, READ_REG-based chip detection (ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6), DTR/RTS bootloader entry, FLASH_BEGIN/DATA/END with progress events per block, soft reboot. Mock-tested against `MockTransport` (uses the new `setSignals` shape from `@serialpilot/driver-kit@0.3.0`).
```

- [ ] **Step 11.2 — Commit**

```bash
git add .changeset/driver-esp-flasher-0-1-0.md
git commit -m "chore: changeset for driver-esp-flasher 0.1.0"
```

---

## Task 12: Final sanity log

- [ ] **Step 12.1 — Confirm green**

```bash
git status
git log --oneline | head -25
npm run lint && npm run typecheck && npm run build && npm test
```

- [ ] **Step 12.2 — Phase 3 done.**

---

## Self-review (run before handoff)

**Spec coverage (§4.4):**
- `class EspFlasher extends Device` with `enterBootloader/sync/chipDetect/eraseFlash/flash/reset` → Task 8 ✓
- SLIP framing (END=0xC0, ESC=0xDB) — outbound encoder + inbound decoder → Task 3 ✓
- ESP ROM commands (SYNC=0x08, READ_REG=0x0A, FLASH_BEGIN=0x02, FLASH_DATA=0x03, FLASH_END=0x04) → Task 4 (Opcode enum) + Task 5 (frames) ✓
- DTR/RTS reset sequence → Task 8 (`enterBootloader`) + Task 1 (Transport.setSignals) ✓
- Events: `'progress'` (bytes written / total), `'chip'` (detected info), `'error'` → Task 8 ✓

**Placeholder scan:** None. Two adaptation points are explicit:
- BinaryCommandQueue test timeouts (20ms default) may be flaky; bump if needed.
- EspFlasher tests use `setTimeout(r, 5)` waits; can be widened to 20ms if flaky.

**Type consistency:**
- `Response` defined in Task 4 used identically by `parseResponse` (Task 5), `BinaryCommandQueue` (Task 7), `EspFlasher.#onData` (Task 8).
- `ChipInfo` defined in Task 4 used by `identifyChip` (Task 6) and `chipDetect` (Task 8).
- `FlashParams` defined in Task 4 used by `flash()` (Task 8).
- `Opcode` enum used as the discriminator across `EspFlasher.ts`'s `enqueue()` calls.
