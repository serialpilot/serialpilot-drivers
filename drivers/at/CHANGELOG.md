# @serialpilot/driver-at

## 0.1.0

### Minor Changes

- Initial release. Generic AT-command framework with `sendCommand()`, URC events, and 5 standard 3GPP helpers (`getIdentity`, `getImei`, `getIccid`, `getSignalStrength`, `getNetworkRegistration`). Multi-line response handling, echo stripping, configurable timeouts, `cancelAll` on close. Mock-tested against `MockTransport`.
