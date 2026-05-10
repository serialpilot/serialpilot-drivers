# `@serialpilot/driver-at` v0.1 — AT-modem framework

**Date:** 2026-05-10
**Author:** Ritesh Rana
**Status:** Approved (via brainstorm)
**Related repo:** `serialpilot/serialpilot-drivers` · depends on `@serialpilot/driver-kit@0.4.0`

## 1. Goal

Ship `@serialpilot/driver-at@0.1.0` — a generic AT-command framework that drives any device speaking the AT command protocol (cellular modems: SIMCom, Quectel, u-blox; LoRa modems: RN2483, Murata; WiFi-via-AT: ESP-AT firmware). Exposes a tiny `sendCommand()` core plus 5 standard 3GPP helpers, dispatches unsolicited result codes (URCs) as events, mock-tested against `MockTransport`. SMS, data (PDP), and built-in GPS are explicit non-goals for v0.1.

## 2. Non-goals (v0.1)

- SMS (CMGS/CMGR/CMGL/CMGD + PDU encoding) — Phase 6 candidate.
- PPP / PDP context (CGDCONT/CGACT) — Phase 6 candidate.
- Built-in GPS (Quectel `AT+QGPSLOC`, etc.) — separate `driver-quectel-gps` or v0.2.
- Vendor-specific quirks (CSQ scaling, custom URCs, `AT+QCFG`) — caller handles via `sendCommand()`.
- Echo auto-detection — caller declares `echo: true|false` at construction.
- Auto-baud / baud-rate handshake.
- Stub-loader / batch-mode equivalent.

## 3. Repository layout

Adds one new workspace package alongside the existing three drivers:

```
drivers/at/
├── src/
│   ├── index.ts                # public exports
│   ├── AtModem.ts              # the public class
│   ├── AtModem.test.ts
│   ├── AtCommandQueue.ts       # internal queue
│   ├── AtCommandQueue.test.ts
│   ├── protocol.ts             # I/O-free parsers
│   ├── protocol.test.ts
│   └── types.ts
├── package.json                # @serialpilot/driver-at@0.1.0
├── tsconfig.json
├── README.md
└── CHANGELOG.md
```

No driver-kit changes required.

## 4. Public API

```ts
class AtModem extends Device {
  constructor(opts: { transport: Transport, echo?: boolean })

  sendCommand(cmd: string, opts?: { timeoutMs?: number }): Promise<AtResponse>

  // Standard 3GPP helpers
  getIdentity():            Promise<string>             // ATI
  getImei():                Promise<string>             // AT+CGSN
  getIccid():               Promise<string>             // AT+CCID
  getSignalStrength():      Promise<SignalStrength>     // AT+CSQ
  getNetworkRegistration(): Promise<NetworkRegistration> // AT+CREG?
}

interface AtResponse {
  /** information lines between command and final result */
  lines: string[]
  /** 'OK' on success; 'ERROR' / '+CME ERROR: 13' / '+CMS ERROR: 22' on failure */
  finalResult: string
}

interface SignalStrength { rssi: number | null, ber: number | null }

interface NetworkRegistration {
  status: 'unregistered' | 'searching' | 'registered-home' | 'denied' | 'unknown' | 'registered-roaming'
  lac?: string
  cellId?: string
}

interface AtError extends Error { code: string }
```

**Events:**
- `'urc'` — `{line: string}` — emitted while no command is in flight; one event per inbound line.
- Inherited from `Device`: `'open' | 'close' | 'state' | 'error' | 'data'`.

## 5. Internals

### Inbound pipeline

```
transport.on('data', chunk) → LineBuffer.push(chunk) → for each line:
  if (commandQueue.isInFlight)  → commandQueue.handleLine(line)
  else                          → this.emit('urc', { line })
```

### `AtCommandQueue`

Promise-based serial queue. Mirrors GRBL's `CommandQueue` shape but adapted for multi-line responses:

- `enqueue(cmd, opts) → Promise<AtResponse>`. Writes `cmd\r\n` via the transport.
- While in-flight: incoming lines accumulate into `response.lines`. When `parseFinalResult(line)` returns non-null, the queue resolves (kind `ok`) or rejects with `AtError` (kinds `error`/`cme`/`cms`) carrying `.code`.
- Echo handling: if `echo: true` was set at construction time, the first response line equals the command verbatim and is silently dropped before accumulation.
- Timeout: per-call `timeoutMs` (default 1000ms), rejects with timeout `AtError`.
- `cancelAll(reason)` rejects every pending and the in-flight item; called on `close()`.

### `protocol.ts` (I/O-free)

| Function | Input | Returns |
|---|---|---|
| `parseFinalResult(line)` | one line | `{kind: 'ok' \| 'error' \| 'cme' \| 'cms', code?: number}` or `null` |
| `parseCsq(line)` | `'+CSQ: 22,99'` | `{rssi: 22, ber: 99}` (raw values; not dBm) |
| `parseCreg(line)` | `'+CREG: 0,5,"FFFE","00112233"'` | `NetworkRegistration` |
| `parseCgsn(lines)` | response lines | IMEI string or `null` |
| `parseCcid(lines)` | response lines | ICCID string or `null` (handles bare-numeric and `+CCID:` formats) |

## 6. Error handling

- Constructor + argument errors throw synchronously.
- All command failures are promise rejections of `sendCommand()` (or specific helpers), carrying typed `AtError` with `.code` set to one of: `ERROR`, `CME:<n>`, `CMS:<n>`, `TIMEOUT`, `CLOSED`, `WRITE_FAILED`.
- Protocol parsers never throw — they return `null` on malformed input.
- `close()` rejects every pending and in-flight queue item with `AtError{code:'CLOSED'}`.

## 7. Testing

- **Unit, mock-first.** Every test runs against `@serialpilot/driver-kit`'s `MockTransport`. Pure parsers tested table-driven (golden-input → expected-output).
- Target ≥ 90% line coverage on every `drivers/at/src/*.ts`.
- ~28 new tests total: 6–8 queue + ~10 protocol + ~10 AtModem.
- HW tests are out of CI; documented as a manual smoke step in the README.

## 8. Release & CI

- Versioning: changesets, semver, v0.1.0 (pre-1.0).
- Publish: OIDC under `@serialpilot/*`, mirroring the existing release workflow.
- CI: same matrix as the rest of the repo (Node 20/22/24 × ubuntu/macos/windows).

## 9. Risks

- **URC interleaving with responses.** Real modems can emit URCs mid-response. v0.1 uses the simple in-flight-vs-idle heuristic; documented as a limitation. v0.2 candidate: optional regex list of known URC patterns the queue routes around even while in-flight.
- **Final-result detection ambiguity.** `+CME ERROR:` and `+CMS ERROR:` look like info lines but are terminal — handled by `parseFinalResult()`.
- **Echo defaults vary.** Caller declares at construction; sending `ATE0` is left to caller. v0.2 candidate: auto-detect.

## 10. Success criteria

- Package published under `@serialpilot/driver-at@0.1.0`.
- ≥ 90% line coverage across the package.
- A user can `npm install serialpilot @serialpilot/driver-at` and read identity, signal strength, IMEI, and registration status from a real cellular modem in under 30 lines.
- CI green across the matrix; no hardware required.
