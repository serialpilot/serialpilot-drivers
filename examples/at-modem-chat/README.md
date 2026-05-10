# at-modem-chat

Queries an AT-command modem for device identity, signal strength, and network registration, then prints any unsolicited result codes (URCs) that arrive.

```sh
npm install
npm start -- /dev/ttyUSB0
```

Default baud rate is 115200. Adjust in `src/index.ts` if your modem uses a different rate.

## What it shows

- `@serialpilot/driver-at` end-to-end against a real port via `serialpilot`.
- Standard 3GPP helpers: `getIdentity()`, `getImei()`, `getIccid()`, `getSignalStrength()`, `getNetworkRegistration()`.
- `'urc'` event handling for inbound unsolicited result codes.