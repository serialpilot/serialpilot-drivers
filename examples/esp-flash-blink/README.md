# esp-flash-blink

Flashes a `.bin` firmware image to an ESP32 / ESP8266 connected over serial. Drives DTR/RTS to enter the bootloader, syncs, identifies the chip, writes the firmware in 1024-byte blocks, and reboots.

```sh
npm install
npm start -- /dev/ttyUSB0 path/to/blink.bin
```

The firmware is written to flash offset `0x10000` (the typical app partition for ESP32 with the default partition table). Adjust in `src/index.ts` for ESP8266 (`0x0000`) or custom partition layouts.

## What it shows

- `@serialpilot/driver-esp-flasher` against a real port.
- DTR/RTS auto-reset bootloader entry via `Transport.setSignals`.
- Chip detection by magic register read.
- Progress streaming during flash.
