import { AtModem } from '@serialpilot/driver-at'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
if (!path) {
  console.error('usage: at-modem-chat <port>')
  process.exit(1)
}

const transport = serialPilotTransport({ path, baudRate: 115200 })
const modem = new AtModem({ transport })

modem.on('urc', ({ line }) => console.log(`URC: ${line}`))

await modem.open()

console.log('Identity:    ', await modem.getIdentity())
console.log('IMEI:        ', await modem.getImei())
console.log('ICCID:       ', await modem.getIccid())

const signal = await modem.getSignalStrength()
console.log(`Signal:       RSSI=${signal.rssi ?? '?'}  BER=${signal.ber ?? '?'}`)

const reg = await modem.getNetworkRegistration()
console.log(`Registration: ${reg.status}${reg.lac ? `  LAC=${reg.lac}` : ''}${reg.cellId ? `  Cell=${reg.cellId}` : ''}`)

await modem.close()
console.log('Done.')
