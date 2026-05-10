# serialpilot-drivers: Flagship driver portfolio (v0.1)

**Date:** 2026-05-09
**Author:** Ritesh Rana
**Status:** Draft — awaiting user approval before plan
**Related repo:** `serialpilot/serialpilot-drivers` (new) · depends on published `serialpilot` and `@serialpilot/*` packages from npm

## 1. Goal

Grow the serialpilot organization by shipping three depth-first, ready-to-use device drivers — **GRBL CNC**, **GPS/NMEA**, and **ESP32/ESP8266 flasher** — as separate npm packages, in a new dedicated monorepo `serialpilot-drivers`. Each driver is best-in-class for its protocol, mock-tested, with runnable examples, and released under `@serialpilot/driver-*`.

The drivers are the first deliberate expansion of serialpilot's product surface beyond the toolkit itself; they're how the brand earns trust with concrete users.

## 2. Non-goals

- A formal "driver SDK" product. We ship a small `driver-kit` of composition helpers, not a framework.
- Vertical lock-in. The three flagships span different verticals on purpose (industrial, sensing, programming).
- Cross-repo workspace links to the existing `serialpilot` monorepo. Drivers consume **published** `serialpilot` packages; both repos release independently.
- Web Serial / browser support in v0.1. Node.js only.
- Modbus, 3D-printer, and ESC/POS drivers (deferred — Modbus is dominated by `modbus-serial`; the others are later phases).

## 3. Repository layout

Repo root: `/Users/ritesh/Downloads/submission_folder/npm-serialpilot/serialpilot-drivers/`
GitHub: `serialpilot/serialpilot-drivers`

```
serialpilot-drivers/
├── drivers/
│   ├── grbl/                  # @serialpilot/driver-grbl
│   ├── gps/                   # @serialpilot/driver-gps
│   └── esp-flasher/           # @serialpilot/driver-esp-flasher
├── packages/
│   └── driver-kit/            # @serialpilot/driver-kit
├── examples/
│   ├── grbl-jog-cli/
│   ├── gps-live-fix/
│   └── esp-flash-blink/
├── docs/
│   └── superpowers/specs/     # this file
├── .changeset/
├── .github/workflows/         # lint, typecheck, test, release
├── package.json               # workspaces: ["drivers/*","packages/*","examples/*"]
├── tsconfig.json              # strict, @tsconfig/node24
├── eslint.config.mjs          # mirror existing serialpilot
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
└── LICENSE                    # MIT
```

Tooling matches the existing serialpilot repo: npm workspaces + lerna + changesets + mocha/nyc + tsx + ESLint 9 flat config + TypeScript strict + OIDC publish.

## 4. Components

### 4.1 `@serialpilot/driver-kit` (shared, intentionally small)

Exports:

- **`Device`** — abstract base class (extends `EventEmitter`). State machine: `closed → opening → open → closing → closed | error`. Methods: `open()`, `close()`, `request()` (pipes through `@serialpilot/command-queue`). Emits `'open' | 'close' | 'error' | 'state' | 'data'`.
- **`MockTransport`** — in-memory bidirectional transport implementing the same shape as a serialpilot port. Used by every driver's tests; lets the test script the firmware side.
- **`EventTaxonomy`** — TypeScript types for the shared event names; drivers extend with their own.
- **`Logger`** — `debug`-namespaced (`serialpilot:driver:<name>`) so users can selectively enable per-driver logs.

Driver-kit ships nothing else. It does not grow into a framework.

### 4.2 `@serialpilot/driver-grbl`

Public API:

```ts
const grbl = new Grbl({ port: serialPilotInstance });
await grbl.open();
await grbl.home();
await grbl.jog({ x: 10, feed: 500 });
for await (const _ of grbl.streamGcode(asyncIterable)) { /* progress */ }
grbl.feedHold();
grbl.cycleStart();
await grbl.softReset();
const status = await grbl.getStatus();
```

Internals:

- `command-queue` for `ok/error` line responses; default 1 in-flight, configurable for buffer streaming.
- `parser-readline` (CRLF) for inbound lines.
- `protocol.ts` decodes:
  - status reports `<Idle|MPos:0,0,0|FS:0,0|...>` → typed object;
  - alarm codes `ALARM:N` → enum + human-readable message;
  - `[MSG:...]` feedback lines → `'feedback'` event.
- Optional `pollStatus(intervalMs = 200)` helper, off by default.

Events: `'status'`, `'alarm'`, `'error'`, `'feedback'`, plus the inherited `Device` events.

### 4.3 `@serialpilot/driver-gps`

Public API:

```ts
const gps = new Gps({ port: serialPilotInstance });
await gps.open();
gps.on('fix', fix => { /* {lat, lon, altMeters, speedKnots, heading, sats, hdop, time} */ });
gps.on('parse-error', err => { /* bad sentence; never thrown */ });
await gps.start();
await gps.stop();
```

Internals:

- `parser-readline` (`\r\n`) for inbound NMEA sentences.
- `protocol.ts` parses GGA + RMC + GSA + GSV. Checksum verified; bad sentences → `'parse-error'` event, never thrown.
- Talker-id agnostic ($GP/$GN/$GL/$GA all accepted).
- Fix-state machine merges sentences arriving within a 1-second window into a single `'fix'`.

No write side in v0.1. PMTK / UBX configuration commands deferred to a later minor.

### 4.4 `@serialpilot/driver-esp-flasher`

Public API:

```ts
const esp = new EspFlasher({ port: serialPilotInstance });
await esp.open();
await esp.enterBootloader();   // DTR/RTS dance
await esp.sync();
const chip = await esp.chipDetect();
await esp.eraseFlash();
await esp.flash({ offset: 0x10000, data: firmware, onProgress: p => {} });
await esp.reset();
```

Internals:

- Outbound SLIP via existing `@serialpilot/parser-slip-encoder`.
- Inbound SLIP via a hand-written Transform decoder (END=0xC0, ESC=0xDB).
- `protocol.ts` implements ESP ROM commands: `SYNC=0x08`, `READ_REG=0x0A`, `FLASH_BEGIN=0x02`, `FLASH_DATA=0x03`, `FLASH_END=0x04`.
- DTR/RTS reset sequence via `serialpilot.set({dtr, rts})`.

Events: `'progress'` (`{written, total}`), `'chip'` (detected info), `'error'`.

This is the hardest of the three; expect ~60% of total effort to land here.

## 5. Cross-cutting design

### 5.1 Error handling

- **All post-`open()` errors are events**, not throws. Constructor and argument-validation errors throw synchronously (programmer errors).
- Runtime errors emit `'error'` with a typed `DriverError` (`{code, message, cause?}`); each driver defines its own code enum (e.g. `'ALARM_HARD_LIMIT'`, `'CHECKSUM_FAILED'`, `'SYNC_TIMEOUT'`).
- **Protocol decoders never throw.** They return `{ok: false, reason}`; the driver decides whether to emit `'error'` or drop.
- **No silent recovery.** A parse failure or unexpected response surfaces; we don't retry-and-pray.
- **Cancellation:** every async method accepts `{signal?: AbortSignal}`. Pending command-queue work is cancellable.

### 5.2 Reconnect

Reconnect is opt-in and **not** built into `Device`. Users wrap with `@serialpilot/reconnect`. Drivers expose a `'state'` event so reconnect logic can re-run init (re-sync GRBL after reconnect, re-arm GPS, re-enter ESP bootloader).

### 5.3 Per-driver package structure

Every driver package contains:

```
src/index.ts        # public API
src/protocol.ts     # I/O-free encode/decode
src/<helpers>.ts    # as needed
test/               # mocha unit tests against MockTransport
README.md           # install + 30-line quickstart + full API table
examples/           # at least one runnable example
CHANGELOG.md        # changesets-managed
package.json        # @serialpilot/driver-<name>
tsconfig.json       # extends root
```

`protocol.ts` is I/O-free on purpose: protocol logic is testable exhaustively without mocking timers/streams, and the same module can be reused later for a Web Serial port or a network bridge.

## 6. Testing strategy

- **Unit, mock-first.** Every driver tested against `MockTransport` with mocha + chai + sinon. Target ≥ 90% line coverage per driver.
- **Protocol tests are pure.** Table-driven suites for GRBL status frames, NMEA sentences, ESP ROM responses.
- **Hardware-in-the-loop = optional, gated.** A `test:hw` script runs against real devices when env vars are set (`HW_GRBL_PORT`, `HW_GPS_PORT`, `HW_ESP_PORT`). Skipped on CI by default; documented in each driver's README.
- **One end-to-end smoke test per driver** opens `MockTransport`, runs the headline workflow (jog GRBL / parse a GPS fix / flash 1KB to fake ESP), and asserts the expected event sequence.

## 7. Release & CI

- **Versioning:** changesets, semver. Each driver and `driver-kit` start at **v0.1.0** to signal pre-1.0 API.
- **Publishing:** OIDC publish to npm under `@serialpilot/*`, mirroring the existing repo's `release` workflow.
- **CI matrix:** Node 20 / 22 / 24 × ubuntu / macos / windows. Workflows: `lint`, `typecheck`, `test`, `release`. Reuse the existing `.github/workflows/*.yml` shapes.
- **No hardware required for CI** to go green.

## 8. Phasing

Each phase is independently shippable; stopping after any phase still delivers value.

1. **Phase 0 — Foundation.** Repo init, tooling (npm workspaces, lerna, changesets, mocha, ESLint, TS strict), `@serialpilot/driver-kit` v0.1.0, CI workflows green, baseline README. *No drivers yet.*
2. **Phase 1 — `@serialpilot/driver-gps` v0.1.0.** Easiest of the three (read-only); proves driver-kit + testing pattern.
3. **Phase 2 — `@serialpilot/driver-grbl` v0.1.0.** Bidirectional + state machine; validates `command-queue` integration.
4. **Phase 3 — `@serialpilot/driver-esp-flasher` v0.1.0.** Hardest; binary protocol, reset dance, progress streaming.
5. **Phase 4 — Polish.** Examples hardened, docs cross-links from main `serialpilot` README, release announcement, scorecard wired.

Phase 0 and Phase 1 each get their own `writing-plans` run; phases 2–4 get plans when their predecessors ship.

## 9. Open questions

- GitHub repo creation: create `serialpilot/serialpilot-drivers` now, or work locally first and push when Phase 0 is green? *(default: local-first, push at end of Phase 0)*
- Cross-link strategy: add a "Drivers" section to the main `serialpilot` README, or only link from the website? *(default: both, but only after Phase 1 ships so the link points to a real package)*

## 10. Success criteria

- Three drivers published to npm under `@serialpilot/*` at v0.1.0.
- Each driver has ≥ 90% unit test coverage, a runnable example, and a README with a working quickstart.
- CI green on all three OS × three Node versions, no hardware required.
- A user can `npm install @serialpilot/driver-grbl` (or gps / esp-flasher) and have a working device in under 30 lines of code.
