# @serialpilot/driver-kit

## 0.1.0

### Minor Changes

- Initial release. `Device` base class, `MockTransport`, `Transport` interface, event taxonomy types, `createLogger` factory.

## 0.3.0

### Minor Changes

- `Transport` interface gains optional `setSignals({dtr, rts})` for DTR/RTS modem control.
- `MockTransport` records all `setSignals` calls to a public `signalsLog` array.
