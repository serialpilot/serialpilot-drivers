---
'@serialpilot/driver-esp-flasher': minor
---

Initial release. ESP32/ESP8266 ROM-bootloader flasher — SLIP framing, SYNC, READ_REG-based chip detection (ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6), DTR/RTS bootloader entry, FLASH_BEGIN/DATA/END with progress events per block, soft reboot. Mock-tested against `MockTransport` (uses the new `setSignals` shape from `@serialpilot/driver-kit@0.3.0`).
