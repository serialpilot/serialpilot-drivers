import type { Gsv } from './types.ts'

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGSV(fields: string[]): Gsv | null {
  if (fields.length < 3) return null
  const totalMessages = num(fields[0])
  const messageNumber = num(fields[1])
  const satsInView = num(fields[2])
  if (totalMessages === null || messageNumber === null || satsInView === null) return null
  const satellites: Gsv['satellites'] = []
  for (let i = 3; i + 3 < fields.length; i += 4) {
    const prn = num(fields[i])
    if (prn === null) continue
    satellites.push({
      prn,
      elevation: num(fields[i + 1]),
      azimuth: num(fields[i + 2]),
      snr: num(fields[i + 3]),
    })
  }
  return { totalMessages, messageNumber, satsInView, satellites }
}
