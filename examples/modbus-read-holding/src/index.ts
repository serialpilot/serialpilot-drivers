import { ModbusRtuMaster } from '@serialpilot/driver-modbus-rtu'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
if (!path) {
  console.error('usage: modbus-read-holding <port>')
  process.exit(1)
}

const SLAVE = 1
const START_ADDR = 0
const QUANTITY = 10

const transport = serialPilotTransport({ path, baudRate: 9600 })
const modbus = new ModbusRtuMaster({ transport })

await modbus.open()

try {
  const regs = await modbus.readHoldingRegisters(SLAVE, START_ADDR, QUANTITY)
  console.log(`Slave ${SLAVE} — holding registers ${START_ADDR}…${START_ADDR + QUANTITY - 1}:`)
  for (let i = 0; i < regs.length; i++) {
    console.log(`  ${String(START_ADDR + i).padStart(4)}: ${regs[i]}`)
  }
} catch (e) {
  console.error('Modbus error:', (e as Error).message)
} finally {
  await modbus.close()
}
