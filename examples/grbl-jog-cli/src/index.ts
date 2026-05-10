import * as readline from 'node:readline'
import { Grbl } from '@serialpilot/driver-grbl'
import { serialPilotTransport } from './serialPilotTransport.ts'

const path = process.argv[2]
if (!path) {
  console.error('usage: grbl-jog-cli <port>')
  process.exit(1)
}

const transport = serialPilotTransport({ path, baudRate: 115200 })
const grbl = new Grbl({ transport })

grbl.on('status', s => {
  const pos = s.mPos ? `MPos:${s.mPos.x.toFixed(2)},${s.mPos.y.toFixed(2)},${s.mPos.z.toFixed(2)}` : ''
  process.stdout.write(`\r[${s.state}] ${pos}      `)
})
grbl.on('alarm', a => console.error(`\nALARM ${a.code}: ${a.message}`))
grbl.on('command-error', e => console.error(`\nerror: ${e.message}`))
grbl.on('feedback', f => console.log(`\n[${f.message}]`))

await grbl.open()
grbl.pollStatus(250)

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
console.log(`Connected to ${path}. Commands: x+ x- y+ y- z+ z- | h home | r reset | q quit`)

rl.on('line', async line => {
  const cmd = line.trim()
  try {
    switch (cmd) {
      case 'h':
        await grbl.home()
        break
      case 'r':
        await grbl.softReset()
        break
      case 'q':
        grbl.pollStatus(0)
        await grbl.close()
        process.exit(0)
      // eslint-disable-next-line no-fallthrough
      case 'x+':
        await grbl.jog({ x: 10, feed: 500 })
        break
      case 'x-':
        await grbl.jog({ x: -10, feed: 500 })
        break
      case 'y+':
        await grbl.jog({ y: 10, feed: 500 })
        break
      case 'y-':
        await grbl.jog({ y: -10, feed: 500 })
        break
      case 'z+':
        await grbl.jog({ z: 1, feed: 100 })
        break
      case 'z-':
        await grbl.jog({ z: -1, feed: 100 })
        break
      default:
        console.log(`unknown command: ${cmd}`)
    }
  } catch (e) {
    console.error('\nerror:', (e as Error).message)
  }
})
