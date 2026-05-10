# plantower-read

Reads particulate matter concentrations from a Plantower PMS5003 / PMS1003 / PMS3003 sensor and prints them to the console.

```sh
npm install
npm start -- /dev/ttyUSB0
```

Default baud rate is 9600. Press ^C to stop.

## What it shows

- `@serialpilot/driver-plantower` end-to-end against a real port via `serialpilot`.
- `'reading'` event for PMS5003/PMS1003 (13-field frame with atmospheric and particle-count data).
- `'reading-compact'` event for PMS3003 (7-field frame).
- `'parse-error'` reporting on bad frames.