import type { NetworkRegistration, RegistrationStatus, SignalStrength } from './types.ts'

export type FinalResult
  = | { kind: 'ok' }
    | { kind: 'error' }
    | { kind: 'cme', code: number }
    | { kind: 'cms', code: number }

const REG_STATUS: Record<number, RegistrationStatus> = {
  0: 'unregistered',
  1: 'registered-home',
  2: 'searching',
  3: 'denied',
  4: 'unknown',
  5: 'registered-roaming',
}

export function parseFinalResult(line: string): FinalResult | null {
  if (line === 'OK') return { kind: 'ok' }
  if (line === 'ERROR') return { kind: 'error' }
  const cme = /^\+CME ERROR:\s*(-?\d+)$/.exec(line)
  if (cme) {
    const code = Number(cme[1])
    return Number.isFinite(code) ? { kind: 'cme', code } : null
  }
  const cms = /^\+CMS ERROR:\s*(-?\d+)$/.exec(line)
  if (cms) {
    const code = Number(cms[1])
    return Number.isFinite(code) ? { kind: 'cms', code } : null
  }
  return null
}

export function parseCsq(line: string): SignalStrength | null {
  const m = /^\+CSQ:\s*(-?\d+),(-?\d+)$/.exec(line)
  if (!m) return null
  const rssi = Number(m[1])
  const ber = Number(m[2])
  if (!Number.isFinite(rssi) || !Number.isFinite(ber)) return null
  return { rssi, ber }
}

export function parseCreg(line: string): NetworkRegistration | null {
  // +CREG: <n>,<stat>[,<lac>,<ci>]
  const m = /^\+CREG:\s*(-?\d+),(-?\d+)(?:,"([^"]+)","([^"]+)")?/.exec(line)
  if (!m) return null
  const stat = Number(m[2])
  const status = REG_STATUS[stat]
  if (!status) return null
  const out: NetworkRegistration = { status }
  if (m[3] !== undefined) out.lac = m[3]
  if (m[4] !== undefined) out.cellId = m[4]
  return out
}

function extractValue(lines: string[], prefix: string): string | null {
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    // Skip echoes and the OK / ERROR result codes.
    if (line === 'OK' || line === 'ERROR') continue
    if (line.startsWith(prefix)) {
      const after = line.slice(prefix.length).trim()
      // Strip surrounding quotes if present.
      if (after.startsWith('"') && after.endsWith('"')) {
        return after.slice(1, -1)
      }
      return after
    }
    // Bare-numeric / hex-numeric line.
    if (/^[0-9A-Fa-f]+$/.test(line)) return line
  }
  return null
}

export function parseCgsn(lines: string[]): string | null {
  return extractValue(lines, '+CGSN:')
}

export function parseCcid(lines: string[]): string | null {
  return extractValue(lines, '+CCID:')
}
