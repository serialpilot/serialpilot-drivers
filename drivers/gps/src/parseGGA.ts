import type { Gga } from './types.ts'

function parseTime(hhmmss: string): Date | null {
  if (!/^\d{6}(\.\d+)?$/.test(hhmmss)) return null
  const h = parseInt(hhmmss.slice(0, 2), 10)
  const m = parseInt(hhmmss.slice(2, 4), 10)
  const s = parseFloat(hhmmss.slice(4))
  const d = new Date(0)
  d.setUTCHours(h, m, Math.floor(s), Math.round((s % 1) * 1000))
  return d
}

function parseLatLon(value: string, hemisphere: string): number | null {
  if (!value || !hemisphere) return null
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const dot = value.indexOf('.')
  const intPart = dot < 0 ? value : value.slice(0, dot)
  if (intPart.length < 3) return null
  const minStart = intPart.length - 2
  const deg = parseInt(value.slice(0, minStart), 10)
  const min = parseFloat(value.slice(minStart))
  if (Number.isNaN(deg) || Number.isNaN(min)) return null
  let v = deg + min / 60
  if (hemisphere === 'S' || hemisphere === 'W') v = -v
  return v
}

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGGA(fields: string[]): Gga | null {
  if (fields.length < 14) return null
  const fixQuality = num(fields[5])
  if (fixQuality === null) return null
  return {
    time: parseTime(fields[0]),
    lat: parseLatLon(fields[1], fields[2]),
    lon: parseLatLon(fields[3], fields[4]),
    fixQuality,
    sats: num(fields[6]),
    hdop: num(fields[7]),
    altMeters: num(fields[8]),
    geoidSepMeters: num(fields[10]),
  }
}
