# serialpilot-drivers

Higher-level device drivers built on [SerialPilot](https://github.com/serialpilot/serialpilot).

This monorepo ships seven packages:

| Package | Version | Purpose |
| --- | --- | --- |
| [`@serialpilot/driver-kit`](./packages/driver-kit/) | 0.1.0 | Shared building blocks: `Device` base, `Transport`, `MockTransport`, `RequestQueue`, `LineBuffer`, `createLogger` |
| [`@serialpilot/driver-at`](./drivers/at/) | 0.1.0 | Generic AT-command framework — cellular/LoRa/WiFi-via-AT modems |
| [`@serialpilot/driver-gps`](./drivers/gps/) | 0.1.0 | NMEA 0183 GPS receiver — GGA/RMC/GSA/GSV, typed `Fix` events |
| [`@serialpilot/driver-grbl`](./drivers/grbl/) | 0.1.0 | GRBL 1.1 CNC controller — typed status, command-queued G-code, real-time control |
| [`@serialpilot/driver-esp-flasher`](./drivers/esp-flasher/) | 0.1.0 | ESP32/ESP8266 ROM-bootloader flasher — SLIP framing, chip detect, flash with progress |
| [`@serialpilot/driver-modbus-rtu`](./drivers/modbus-rtu/) | 0.1.0 | Modbus RTU master — industrial automation, building management, energy meters |
| [`@serialpilot/driver-plantower`](./drivers/plantower/) | 0.1.0 | Plantower PM sensor — PMS5003/PMS1003/PMS3003 particulate matter readings |

All drivers consume the published `serialpilot` core toolkit from npm. Each driver's own README has install + quickstart + API reference.

## Examples

Runnable examples live under [`examples/`](./examples/):

- [`at-modem-chat`](./examples/at-modem-chat/) — query an AT modem for identity, signal, and registration
- [`gps-live-fix`](./examples/gps-live-fix/) — print live NMEA fixes
- [`grbl-jog-cli`](./examples/grbl-jog-cli/) — interactive CNC jog control
- [`esp-flash-blink`](./examples/esp-flash-blink/) — flash a `.bin` to an ESP chip
- [`modbus-read-holding`](./examples/modbus-read-holding/) — read holding registers from a Modbus RTU slave
- [`plantower-read`](./examples/plantower-read/) — stream particulate matter readings from a Plantower PM sensor

Each example includes a small `serialPilotTransport.ts` adapter that wraps `SerialPilot`'s callback-style API in the promise-based `Transport` interface that drivers expect.

## Status

All flagship phases delivered. Lint/typecheck/build clean across all workspaces, ≥ 90% line coverage on every driver source file. CI matrix: Node 20/22/24 × ubuntu/macos/windows.

## Developing

```sh
git clone git@github.com:serialpilot/serialpilot-drivers.git
cd serialpilot-drivers
npm install
npm run lint
npm run typecheck
npm run build
npm test
```

All four must pass before opening a PR. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
