# gps-live-fix

Print live NMEA fix events from a connected GPS receiver.

```sh
npm install
npm start -- /dev/ttyUSB0
```

Default baud rate is 9600. Adjust in `src/index.ts` if your receiver uses a different rate.

## What it shows

- `@serialpilot/driver-gps` end-to-end against a real port via `serialpilot`.
- `'fix'` event composition (GGA + RMC merged within a 1s window).
- `'parse-error'` reporting on bad sentences.
