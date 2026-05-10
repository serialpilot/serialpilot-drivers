# @serialpilot/driver-kit

## 0.1.0

### Minor Changes

- Initial release. `Device` base class, `MockTransport`, `Transport` interface, event taxonomy types, `createLogger` factory.

## 0.2.0

### Minor Changes

- Added typed `Transport.off()` overloads matching `on()`; consumers no longer need `as never` casts.
- Documented `open()` retry-from-error policy: a failed open transitions to `'error'` state, and a subsequent `open()` retries via the normal `'opening'` path.
- `dist/` build output for npm publish; `main`/`types`/`exports` now point at compiled `.js`/`.d.ts`.

## 0.3.0

### Minor Changes

- `Transport` interface gains optional `setSignals({dtr, rts})` for DTR/RTS modem control.
- `MockTransport` records all `setSignals` calls to a public `signalsLog` array.

## 0.4.0

### Minor Changes

- Promoted `LineBuffer` (CRLF/LF chunked line splitter) from `drivers/gps` and `drivers/grbl` into the kit. Both drivers now consume it from `@serialpilot/driver-kit` so they don't drift.

## 0.5.0

### Minor Changes

- Promoted `RequestQueue<TResp>` (generic FIFO request/response queue with timeouts, `cancelAll`, and configurable `maxInFlight`) into the kit. Drivers GRBL, ESP-flasher, AT, and Modbus-RTU all consume it directly. Their per-driver queue files become thin wrappers that own only response recognition.
