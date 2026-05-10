# `@serialpilot/driver-plantower` v0.1 — Plantower PM sensor driver

**Date:** 2026-05-10
**Author:** Ritesh Rana
**Status:** Approved
**Related repo:** `serialpilot/serialpilot-drivers` · depends on `@serialpilot/driver-kit@0.5.0`

## 1. Goal

Ship `@serialpilot/driver-plantower@0.1.0` — a typed, mock-testable Plantower particulate matter sensor driver for PMS5003, PMS1003, and PMS3003. Active mode only: the sensor autonomously transmits readings every ~1 s; the driver listens, frames, parses, and emits typed events. Follows the same read-only pattern as the GPS driver.

## 2. Non-goals (v0.1)

- **Passive-mode commands.** No read/sleep/wake commands; passive mode would add a `RequestQueue<void>` wrapper in v0.2.
- **PMS5003ST.** That variant adds an HCHO field; deferred.
- **Write API of any kind.** The driver is purely a listener.
- **Model auto-detection beyond frame length.** PMS5003 and PMS1003 share identical frame format; `RawReading.model` defaults to `'PMS5003'` for 32-byte frames.
- **Inter-frame timing.** Frames are detected by start bytes + length header, which is reliable for single-sensor active mode.

## 3. Repository layout

```
drivers/plantower/
├── src/
│   ├── index.ts                    # barrel exports
│   ├── Plantower.ts                # main class (extends Device)
│   ├── Plantower.test.ts           # integration tests vs MockTransport
│   ├── FrameParser.ts              # byte accumulator → complete frame Buffers
│   ├── FrameParser.test.ts          # unit tests for framing
│   ├── parseFrame.ts               # buffer → Reading/CompactReading/RawReading
│   ├── parseFrame.test.ts           # unit tests for parsing
│   └── types.ts                     # Reading, CompactReading, RawReading, ParseError, ParseResult
├── package.json                     # @serialpilot/driver-plantower@0.1.0
├── tsconfig.json
├── README.md
└── CHANGELOG.md
```

No driver-kit changes required. `Plantower` uses `Device`, `Transport`, and `MockTransport` from `@serialpilot/driver-kit`.

## 4. Public API

```ts
class Plantower extends Device {
  constructor(opts: PlantowerOptions)
  async start(): Promise<void>   // begin processing frames
  async stop(): Promise<void>     // pause processing, clear buffer
}

interface PlantowerOptions {
  transport: Transport
}
```

`open()` / `close()` inherited from `Device`.

### Events

| Event | Payload | Notes |
| --- | --- | --- |
| `'reading'` | `Reading` | PMS5003 / PMS1003 13-field frame |
| `'reading-compact'` | `CompactReading` | PMS3003 7-field frame (no atmospheric, no particle counts) |
| `'reading-raw'` | `RawReading` | Every valid frame, regardless of model |
| `'parse-error'` | `ParseError` | Bad start bytes, length mismatch, failed checksum |
| Inherited | `'open' \| 'close' \| 'state' \| 'error' \| 'data'` | From `Device` |

### Types

```ts
// PMS5003 / PMS1003 — 13-field frame (frameLength = 28)
interface Reading {
  pm1_0Cf1: number        // PM1.0 CF=1 (μg/m³)
  pm2_5Cf1: number        // PM2.5 CF=1
  pm10Cf1: number         // PM10  CF=1
  pm1_0: number           // PM1.0 atmospheric (μg/m³)
  pm2_5: number           // PM2.5 atmospheric
  pm10: number            // PM10  atmospheric
  particles0_3: number    // >0.3μm counts/0.1L
  particles0_5: number    // >0.5μm
  particles1_0: number    // >1.0μm
  particles2_5: number    // >2.5μm
  particles5_0: number    // >5.0μm
  particles10: number     // >10μm
}

// PMS3003 — 7-field frame (frameLength = 20)
interface CompactReading {
  pm1_0Cf1: number
  pm2_5Cf1: number
  pm10Cf1: number
  pm1_0: number           // same as CF1 for PMS3003 (no separate atmospheric)
  pm2_5: number
  pm10: number
}

// Raw decoded frame — all words as-is
interface RawReading {
  model: 'PMS5003' | 'PMS1003' | 'PMS3003'
  frameLength: number
  words: number[]          // all data words in order
  checksumOk: boolean
}

interface ParseError {
  reason: string
}

type ParseResult =
  | { ok: true, kind: 'full', data: Reading, raw: RawReading }
  | { ok: true, kind: 'compact', data: CompactReading, raw: RawReading }
  | { ok: false, error: ParseError }
```

### Event emission logic

- `frameLength === 28` (13 data words) → emit `'reading'` with `Reading` + `'reading-raw'` with `RawReading` (model defaults to `'PMS5003'`).
- `frameLength === 20` (7 data words) → emit `'reading-compact'` with `CompactReading` + `'reading-raw'` with `RawReading` (model `'PMS3003'`).
- Invalid frame (bad start bytes, wrong length, checksum mismatch) → emit `'parse-error'`, never throw.

## 5. Internals

### `FrameParser`

Pure, stateful byte accumulator. No I/O. Follows the same pattern as `LineBuffer` (GPS) and `FrameAccumulator` (Modbus).

```ts
class FrameParser {
  #buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[]
  // 1. Concatenate chunk onto internal buffer
  // 2. Scan for 0x42 0x4D start marker
  // 3. Read frameLength from bytes 2–3 (big-endian)
  // 4. Total frame = 4 + frameLength bytes (2 start + 2 length + frameLength including checksum)
  // 5. If buffer has >= total bytes, validate checksum, yield complete frame Buffer
  // 6. If start bytes not found at current position, discard bytes until found
  // 7. Return array of complete frame Buffers

  clear(): void  // reset internal buffer
}
```

Checksum: sum of all bytes from start byte (0x42) through the byte before the checksum, as a big-endian uint16. The last 2 bytes of every frame are this checksum.

### `parseFrame`

Pure function, no side effects:

```ts
function parseFrame(buf: Buffer): ParseResult
```

- Reads start bytes, frame length, and data words (big-endian uint16 each).
- `frameLength === 28` → `kind: 'full'`, maps 13 words to `Reading`.
- `frameLength === 20` → `kind: 'compact'`, maps 7 words to `CompactReading`.
- Unexpected frame length, bad start bytes, or checksum mismatch → `{ ok: false, error: ParseError }`.

### `Plantower` main class

```ts
class Plantower extends Device {
  #parser = new FrameParser()
  #processing = false

  async start() { this.#processing = true }
  async stop()  { this.#processing = false; this.#parser.clear() }

  #onData = (chunk: Buffer) => {
    if (!this.#processing) return
    const frames = this.#parser.push(chunk)
    for (const frame of frames) {
      const r = parseFrame(frame)
      if (!r.ok) { this.emit('parse-error', r.error); continue }
      if (r.kind === 'full')    this.emit('reading', r.data)
      if (r.kind === 'compact') this.emit('reading-compact', r.data)
      this.emit('reading-raw', r.raw)
    }
  }
}
```

## 6. Error handling

- **Frame-level errors** (bad start bytes, invalid length, checksum failure) → `parse-error` event, never thrown.
- **Transport errors** → inherited from `Device` (`'error'` event).
- **No queue, no timeouts, no cancels** — passive listener only for v0.1.

## 7. Testing

- **`FrameParser`**: Byte-by-byte injection, multi-frame in one chunk, partial start, garbage bytes before valid frame, mid-frame truncation, multiple complete frames in a single push.
- **`parseFrame`**: Golden frames for PMS5003 (32-byte) and PMS3003 (24-byte), bad start bytes, bad checksum, wrong frame length, truncated buffer.
- **`Plantower` integration**: Inject byte streams via `MockTransport`, assert typed events, verify `start()`/`stop()` behavior, fragmented injection, parse-error on bad frames, `stop()` clears buffer.
- **Target**: ≥ 90% line coverage on every src file. ~25 new tests.

## 8. Release & CI

Same as the rest of the repo. Single changeset. v0.1.0. Update root README driver table.

## 9. Risks

- **PMS5003 vs PMS1003 indistinguishable on the wire.** Both produce identical 32-byte frames. The `RawReading.model` field defaults to `'PMS5003'` for 32-byte frames; consumers who know they have a PMS1003 can ignore or override this.
- **Garbage bytes between frames.** The `FrameParser` discards bytes until it finds `0x42 0x4D`, which is robust against noise for single-sensor use but could theoretically mis-detect `0x42 0x4D` inside a noise burst. Checksum validation mitigates this.
- **9600 baud assumption.** Plantower sensors default to 9600 baud with 8N1. The driver does not configure baud rate — the caller must open the `Transport` at the correct rate.

## 10. Success criteria

- `@serialpilot/driver-plantower@0.1.0` published.
- A user can `npm install serialpilot @serialpilot/driver-plantower` and receive typed PM readings from a PMS5003 in under 20 lines.
- ≥ 90% line coverage; CI green; no hardware required.
- Frame parsing survives byte-by-byte injection, multi-frame chunks, and garbage-prefixed streams.