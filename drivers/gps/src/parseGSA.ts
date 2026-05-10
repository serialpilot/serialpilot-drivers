import type { Gsa } from './types.ts'

function num(s: string): number | null {
  if (s === '' || s === undefined) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseGSA(fields: string[]): Gsa | null {
  if (fields.length < 17) return null
  const mode = fields[0] === 'A' || fields[0] === 'M' ? fields[0] as 'A' | 'M' : null
  const fixTypeRaw = num(fields[1])
  let fixType: 1 | 2 | 3 | null = null
  if (fixTypeRaw === 1 || fixTypeRaw === 2 || fixTypeRaw === 3) fixType = fixTypeRaw
  else if (fixTypeRaw !== null) return null
  const prns: number[] = []
  for (let i = 2; i <= 13; i++) {
    const p = num(fields[i])
    if (p !== null) prns.push(p)
  }
  return {
    mode,
    fixType,
    prns,
    pdop: num(fields[14]),
    hdop: num(fields[15]),
    vdop: num(fields[16]),
  }
}
