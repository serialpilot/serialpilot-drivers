---
'@serialpilot/driver-kit': minor
---

Promoted `RequestQueue<TResp>` (generic FIFO request/response queue with timeouts, `cancelAll`, and configurable `maxInFlight`) into the kit. Drivers GRBL, ESP-flasher, AT, and Modbus-RTU all consume it directly; their per-driver queue files become thin wrappers that own only response recognition.
