import type { Status, Vec3 } from './types.ts'

function parseVec3(value: string): Vec3 | null {
  const parts = value.split(',')
  if (parts.length !== 3) return null
  const [x, y, z] = parts.map(p => Number(p))
  if (![x, y, z].every(Number.isFinite)) return null
  return { x, y, z }
}

function num(s: string): number | null {
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function parseStatus(line: string): Status | null {
  if (!line.startsWith('<') || !line.endsWith('>')) return null
  const inner = line.slice(1, -1)
  if (inner.length === 0) return null
  const parts = inner.split('|')
  const state = parts[0]
  if (state.length === 0) return null
  const out: Status = { state }
  for (let i = 1; i < parts.length; i++) {
    const colon = parts[i].indexOf(':')
    if (colon < 0) continue
    const key = parts[i].slice(0, colon)
    const value = parts[i].slice(colon + 1)
    switch (key) {
      case 'MPos': {
        const v = parseVec3(value)
        if (!v) return null
        out.mPos = v
        break
      }
      case 'WPos': {
        const v = parseVec3(value)
        if (!v) return null
        out.wPos = v
        break
      }
      case 'WCO': {
        const v = parseVec3(value)
        if (!v) return null
        out.wco = v
        break
      }
      case 'FS': {
        const fs = value.split(',')
        if (fs.length !== 2) return null
        const f = num(fs[0])
        const s = num(fs[1])
        if (f === null || s === null) return null
        out.feed = f
        out.spindle = s
        break
      }
      case 'Bf': {
        const bf = value.split(',')
        if (bf.length !== 2) return null
        const p = num(bf[0])
        const r = num(bf[1])
        if (p === null || r === null) return null
        out.plannerAvail = p
        out.rxAvail = r
        break
      }
      case 'Pn':
        out.pins = value
        break
      case 'Ov': {
        const ov = value.split(',')
        if (ov.length !== 3) return null
        const f = num(ov[0])
        const r = num(ov[1])
        const s = num(ov[2])
        if (f === null || r === null || s === null) return null
        out.override = { feed: f, rapid: r, spindle: s }
        break
      }
      // unknown: ignored
    }
  }
  return out
}
