import { Plantower } from '@serialpilot/driver-plantower'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
if (!path) {
  console.error('usage: plantower-read <port>')
  process.exit(1)
}

const transport = serialPilotTransport({ path, baudRate: 9600 })
const sensor = new Plantower({ transport })

sensor.on('reading', r => {
  console.log(
    `[reading]  PM1=${r.pm1_0}  PM2.5=${r.pm2_5}  PM10=${r.pm10} μg/m³`
    + (r.pm1_0atm !== undefined ? `  |  atm PM2.5=${r.pm2_5atm} PM10=${r.pm10atm}` : ''),
  )
})

sensor.on('reading-compact', r => {
  console.log(`[compact]  PM2.5=${r.pm2_5}  PM10=${r.pm10} μg/m³`)
})

sensor.on('parse-error', e => console.warn('parse error:', e.reason))

await sensor.open()
await sensor.start()
console.log(`Listening for PM readings on ${path}... ^C to exit`)

process.on('SIGINT', async () => {
  await sensor.stop()
  await sensor.close()
  process.exit(0)
})
