# @serialpilot/driver-kit

## 0.1.0

### Minor Changes

- Initial release. `Device` base class, `Transport` interface, `MockTransport`, `LineBuffer` (CRLF/LF chunked line splitter), `RequestQueue<TResp>` (generic FIFO request/response queue with timeouts, `cancelAll`, and configurable `maxInFlight`), event taxonomy types, `createLogger` factory.
- `Transport` interface includes optional `setSignals({dtr, rts})` for DTR/RTS modem control.
- `MockTransport` records all `setSignals` calls to a public `signalsLog` array.
- `Device.open()` retry-from-error policy: a failed open transitions to `'error'` state, and a subsequent `open()` retries via the normal `'opening'` path.
- `dist/` build output for npm publish; `main`/`types`/`exports` point at compiled `.js`/`.d.ts`.