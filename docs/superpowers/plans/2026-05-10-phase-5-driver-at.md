# Phase 5 — `@serialpilot/driver-at` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@serialpilot/driver-at@0.1.0` — generic AT-command framework + 5 standard 3GPP helpers (`getIdentity`, `getImei`, `getIccid`, `getSignalStrength`, `getNetworkRegistration`). Mock-tested against `MockTransport`. ≥ 90% line coverage on every src file.

**Architecture:** `AtModem extends Device`. Transport bytes pipe through `LineBuffer` (from `@serialpilot/driver-kit@0.4.0`); each line goes to `AtCommandQueue` if a command is in flight, otherwise emits `'urc'`. The queue is a multi-line variant of GRBL's `CommandQueue` — info lines accumulate into a `response.lines` array until `parseFinalResult(line)` recognises a terminal `OK` / `ERROR` / `+CME ERROR: N` / `+CMS ERROR: N`. Pure parsers in `protocol.ts` are I/O-free and table-tested.

**Tech Stack:** TypeScript strict · `@serialpilot/driver-kit@0.4.0` (workspace `*`) · mocha + chai + nyc + tsx — same toolchain.

**Repo state at start:** `main` at `46c3825` (Phase 4 merge). Working tree clean. Pre-existing unstaged changes: none.

---

## File Structure

```
drivers/at/
├── src/
│   ├── index.ts
│   ├── AtModem.ts
│   ├── AtModem.test.ts
│   ├── AtCommandQueue.ts
│   ├── AtCommandQueue.test.ts
│   ├── protocol.ts
│   ├── protocol.test.ts
│   └── types.ts
├── package.json
├── tsconfig.json
├── README.md
└── CHANGELOG.md
```

---

## Task 1: Scaffold `@serialpilot/driver-at`

Mirror `drivers/grbl/`'s shape. Files: `package.json`, `tsconfig.json`, `README.md`, `CHANGELOG.md`, `src/index.ts` (placeholder `export {}`). After files: `npm install` to refresh workspaces, then commit.

Commit: `feat(driver-at): scaffold package skeleton at v0.1.0`

## Task 2: Shared types

Create `drivers/at/src/types.ts` with `AtResponse`, `SignalStrength`, `NetworkRegistration`, `AtError`, `AtErrorCode` (`'ERROR'|'TIMEOUT'|'CLOSED'|'WRITE_FAILED'|'CME:<n>'|'CMS:<n>'`), and a `makeAtError(code, message)` helper. Typecheck. Commit: `feat(driver-at): shared types`.

## Task 3: `protocol.ts` (TDD)

Tests first (~10), then impl. Functions:

- `parseFinalResult(line: string): {kind: 'ok'|'error'|'cme'|'cms', code?: number} | null`
- `parseCsq(line: string): {rssi: number|null, ber: number|null} | null`
- `parseCreg(line: string): NetworkRegistration | null`
- `parseCgsn(lines: string[]): string | null`
- `parseCcid(lines: string[]): string | null`

Each test fixture: known modem-output line(s) → expected typed object or `null`. Cover the textbook formats and the common malformed cases (missing colon, non-numeric code, wrong arity).

Commit: `feat(driver-at): protocol parsers (final result, CSQ, CREG, CGSN, CCID)`.

## Task 4: `AtCommandQueue.ts` (TDD)

Tests (~7) cover:

1. enqueue → resolves on `OK` with collected info lines
2. rejects on `ERROR` with `AtError{code:'ERROR'}`
3. rejects on `+CME ERROR: 13` with `code: 'CME:13'`
4. rejects on `+CMS ERROR: 22` with `code: 'CMS:22'`
5. echo stripping: when `echo: true` at construction, first response line equals command and is dropped
6. timeout rejects with `code: 'TIMEOUT'`
7. `cancelAll('reason')` rejects in-flight and pending with `Error('reason')`

Impl mirrors `drivers/grbl/src/CommandQueue.ts` but with multi-line accumulation and the four final-result kinds. The write callback is invoked with the raw command string (the queue itself appends `\r\n`).

Commit: `feat(driver-at): AtCommandQueue with multi-line responses + echo stripping`.

## Task 5: `AtModem.ts` (TDD)

Tests (~10):

1. constructor wires `'data'` → LineBuffer → queue/URC dispatch
2. `sendCommand('AT')` resolves with `AtResponse{lines:[], finalResult:'OK'}`
3. `sendCommand` rejects on injected `ERROR` with typed `AtError`
4. URC emission: inject a line while no command in flight → `'urc'` event
5. URC suppression: inject a line while command is in flight → no URC; line goes into the response
6. `getIdentity()` resolves with concatenated info lines from `ATI`
7. `getImei()` returns the IMEI from `+CGSN` or bare-numeric formats
8. `getSignalStrength()` returns `{rssi: 22, ber: 99}` for `+CSQ: 22,99`
9. `getNetworkRegistration()` returns `{status:'registered-home'}` for `+CREG: 0,1`
10. `close()` rejects pending commands with `code:'CLOSED'`

Impl: `AtModem` constructor instantiates `LineBuffer` and `AtCommandQueue({write: line => transport.write(line + '\r\n'), echo: opts.echo})`. The 5 helper methods call `sendCommand()` with the right AT verb and route the response through the matching protocol parser; null parses raise `AtError{code:'ERROR'}` with a clear message.

Commit: `feat(driver-at): AtModem class with sendCommand + 5 helpers`.

## Task 6: Wire public exports

`drivers/at/src/index.ts`:

```ts
export { AtModem } from './AtModem.ts'
export type { AtModemOptions } from './AtModem.ts'
export { AtCommandQueue } from './AtCommandQueue.ts'
export {
  parseFinalResult,
  parseCsq,
  parseCreg,
  parseCgsn,
  parseCcid,
} from './protocol.ts'
export { makeAtError } from './types.ts'
export type {
  AtResponse,
  AtError,
  AtErrorCode,
  SignalStrength,
  NetworkRegistration,
} from './types.ts'
```

Smoke-test runtime keys: `AtCommandQueue, AtModem, makeAtError, parseCcid, parseCgsn, parseCreg, parseCsq, parseFinalResult`.

Commit: `feat(driver-at): wire public exports`.

## Task 7: Whole-repo verification

`npm run lint && npm run typecheck && npm run build && npm test`. Expected: all green; `npm test` reports 163 + ~28 = ~191 tests passing. Coverage on `drivers/at/src/*.ts` ≥ 90% lines on every file.

If lint surfaces auto-fixable issues, run `npm run format`. Manually expand any multi-statement lines (same kind of fixup as Phase 2/3/4). Don't weaken rules.

Commit any fixups: `fix(driver-at): apply eslint --fix and address verification issues`.

## Task 8: Changeset

`.changeset/driver-at-0-1-0.md` — initial release marker.

```md
---
'@serialpilot/driver-at': minor
---

Initial release. Generic AT-command framework with sendCommand(), URC events, and 5 standard 3GPP helpers (identity, IMEI, ICCID, signal strength, network registration). Works with cellular modems (SIMCom, Quectel, u-blox), LoRa modems, ESP-AT firmware, and any AT-speaking device. Mock-tested against MockTransport.
```

Commit: `chore: changeset for driver-at 0.1.0`.

## Task 9: Update root README

Add a row to the package table in the root `README.md` for `@serialpilot/driver-at@0.1.0` between `driver-kit` and the device drivers, with summary "Generic AT-command framework — cellular/LoRa/WiFi-via-AT modems".

Commit: `docs(readme): add driver-at to the package table`.

## Task 10: Final review + merge

Dispatch a holistic reviewer subagent (same pattern as Phases 0–4). Address any must-fix items. Then:

```sh
git checkout main
git merge --no-ff feat/phase-5-driver-at -m "Merge Phase 5: @serialpilot/driver-at v0.1.0"
git branch -d feat/phase-5-driver-at
```

Re-run all four checks on `main`; confirm clean.

---

## Reuse from existing code

| Need | Reuse | Source path |
|---|---|---|
| Base class with state machine | `Device` | `packages/driver-kit/src/Device.ts` |
| Transport interface | `Transport` | `packages/driver-kit/src/Transport.ts` |
| Line splitter | `LineBuffer` | `packages/driver-kit/src/lineBuffer.ts` |
| Test double for transport | `MockTransport` | `packages/driver-kit/src/MockTransport.ts` |
| Queue pattern (mirror, don't import) | `CommandQueue` shape | `drivers/grbl/src/CommandQueue.ts` |
| Build/tsconfig/changeset/README templates | Mirror `drivers/grbl/` | `drivers/grbl/{package,tsconfig}.json`, `drivers/grbl/{README,CHANGELOG}.md` |

---

## Self-review

**Spec coverage check (against `2026-05-10-driver-at-design.md`):**
- §3 Layout → Task 1 ✓
- §4 Public API → Tasks 2, 5, 6 ✓
- §5 Internals → Tasks 3, 4, 5 ✓
- §6 Error handling → Tasks 2 (types), 4 (queue), 5 (helpers raise on null parse) ✓
- §7 Testing → Tasks 3, 4, 5 (TDD with table-driven parsers, mock-tested class) ✓
- §8 Release/CI → Tasks 8, 9 ✓
- §9 Risks → URC heuristic documented in README (Task 1) and tested (Task 5)

**Type consistency:** `AtResponse`, `AtError`, `SignalStrength`, `NetworkRegistration`, `AtErrorCode` all defined in Task 2 (`types.ts`); used identically in Tasks 3–6.

**Placeholder scan:** none — every code step has full content the implementer can paste verbatim. The protocol-parser test inputs are concrete real-world examples (`+CSQ: 22,99`, `+CREG: 0,5,"FFFE","00112233"`, etc.) sufficient to exercise the impl.
