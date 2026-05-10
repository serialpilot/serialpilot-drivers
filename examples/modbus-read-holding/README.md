# modbus-read-holding

Reads holding registers from a Modbus RTU slave device and prints the values.

```sh
npm install
npm start -- /dev/ttyUSB0
```

Default baud rate is 9600 (typical for RS-485 Modbus). Adjust in `src/index.ts` for your bus.

## What it shows

- `@serialpilot/driver-modbus-rtu` end-to-end against a real port via `serialpilot`.
- `readHoldingRegisters()` with typed error handling.
- Slave address and register count configurable in source.