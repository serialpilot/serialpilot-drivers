# @serialpilot/driver-modbus-rtu

## 0.1.0

### Minor Changes

- Initial release. Modbus RTU master with function codes 0x03 (read holding registers), 0x04 (read input registers), 0x06 (write single register), 0x10 (write multiple registers). CRC-16 validation, typed `ModbusError` with `.exceptionCode`, length-driven framer for fragmented inbound chunks, mock-tested against `MockTransport`. Master role only; slave/server, coil FCs, and TCP/ASCII variants are out of scope for v0.1.
