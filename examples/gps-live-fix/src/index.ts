import { Gps } from '@serialpilot/driver-gps'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
if (!path) {
  console.error('usage: gps-live-fix <port>')
  process.exit(1)
}

const transport = serialPilotTransport({ path, baudRate: 9600 })
const gps = new Gps({ transport })

gps.on('fix', f => {
  const lat = f.lat.toFixed(6)
  const lon = f.lon.toFixed(6)
  const alt = f.altMeters?.toFixed(1) ?? '?'
  console.log(`${f.time.toISOString()}  ${lat},${lon}  alt=${alt}m  sats=${f.sats ?? '?'}  hdop=${f.hdop ?? '?'}`)
})
gps.on('parse-error', e => console.error('!', e.reason))

await gps.open()
await gps.start()
console.log(`Listening for NMEA fixes on ${path}... ^C to exit`)

process.on('SIGINT', async () => {
  await gps.stop()
  await gps.close()
  process.exit(0)
})
