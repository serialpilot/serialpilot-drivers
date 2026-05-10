---
'@serialpilot/driver-gps': minor
---

Initial release. NMEA 0183 GPS receiver driver — parses GGA/RMC/GSA/GSV with checksum verification, emits a typed `'fix'` event composed from GGA + RMC arriving within a 1-second window, surfaces bad sentences as `'parse-error'` events instead of throwing. Talker-ID agnostic ($GP/$GN/$GL/$GA accepted). Read-only (no write side in v0.1).
