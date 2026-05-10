---
'@serialpilot/driver-modbus-rtu': minor
---

Initial release. Modbus RTU master with FC 0x03 (read holding regs), 0x04 (read input regs), 0x06 (write single reg), 0x10 (write multiple regs). CRC-16 validation, typed `ModbusError` with `.exceptionCode`, length-driven framer, mock-tested against `MockTransport`. Master role only; slave/server, coil FCs, and TCP/ASCII variants are out of scope for v0.1.
