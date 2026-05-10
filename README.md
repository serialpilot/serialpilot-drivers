# serialpilot-drivers

Higher-level device drivers built on [SerialPilot](https://github.com/serialpilot/serialpilot).

This repo is the home of:

- **`@serialpilot/driver-kit`** — small shared building blocks: `Device` base class, `MockTransport` for tests, debug logger.
- **`@serialpilot/driver-grbl`** — GRBL CNC controller driver. *(coming in Phase 2)*
- **`@serialpilot/driver-gps`** — NMEA 0183 GPS receiver driver. *(coming in Phase 1)*
- **`@serialpilot/driver-esp-flasher`** — ESP32 / ESP8266 ROM-bootloader flasher. *(coming in Phase 3)*

Drivers consume the published `serialpilot` and `@serialpilot/*` packages from npm. The core toolkit lives in [`serialpilot/serialpilot`](https://github.com/serialpilot/serialpilot).

## Status

Phase 0 — Foundation. Toolchain, CI, and `driver-kit` only.

## Developing

```sh
git clone git@github.com:serialpilot/serialpilot-drivers.git
cd serialpilot-drivers
npm install
npm test
```

## License

MIT — see [LICENSE](LICENSE).
