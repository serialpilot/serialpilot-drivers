import { readFile } from 'node:fs/promises'
import { EspFlasher } from '@serialpilot/driver-esp-flasher'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
const binPath = process.argv[3]
if (!path || !binPath) {
  console.error('usage: esp-flash-blink <port> <firmware.bin>')
  process.exit(1)
}

const transport = serialPilotTransport({ path, baudRate: 115200 })
const esp = new EspFlasher({ transport })

await esp.open()
console.log('Entering bootloader...')
await esp.enterBootloader()
console.log('Syncing...')
await esp.sync()
const chip = await esp.chipDetect()
console.log(`Chip detected: ${chip.name} (magic 0x${chip.magic.toString(16).toUpperCase()})`)

const data = await readFile(binPath)
console.log(`Flashing ${data.length} bytes at offset 0x10000...`)

esp.on('progress', p => {
  const pct = (p.written / p.total * 100).toFixed(1)
  process.stdout.write(`\r${pct}%  ${p.written}/${p.total} bytes`)
})

await esp.flash({ offset: 0x10000, data })
console.log('\nResetting into application...')
await esp.reset()
await esp.close()
console.log('Done.')
