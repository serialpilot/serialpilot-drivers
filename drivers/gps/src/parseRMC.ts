import type { Rmc } from './types.ts'

function parseTime(hhmmss: string): Date | null {
  if (!/^\d{6}(\.\d+)?$/.test(hhmmss)) return null
  const h = parseInt(hhmmss.slice(0, 2), 10)
  const m = parseInt(hhmmss.slice(2, 4), 10)
  const s = parseFloat(hhmmss.slice(4))
  const d = new Date(0)
  d.setUTCHours(h, m, Math.floor(s), Math.round((s % 1) * 1000))
  return d
}

function parseDate(ddmmyy: string): Date | null {
  if (!/^\d{6}$/.test(ddmmyy)) return null
  const dd = parseInt(ddmmyy.slice(0, 2), 10)
  const mm = parseInt(ddmmyy.slice(2, 4), 10) - 1
  const yy = parseInt(ddmmyy.slice(4), 10)
  const year = yy < 80 ? 2000 + yy : 1900 + yy
  return new Date(Date.UTC(year, mm, dd))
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

export function parseRMC(fields: string[]): Rmc | null {
  if (fields.length < 9) return null
  return {
    time: parseTime(fields[0]),
    active: fields[1] === 'A',
    lat: parseLatLon(fields[2], fields[3]),
    lon: parseLatLon(fields[4], fields[5]),
    speedKnots: num(fields[6]),
    heading: num(fields[7]),
    date: parseDate(fields[8]),
  }
}
