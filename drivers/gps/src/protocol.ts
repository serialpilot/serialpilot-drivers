import { verifySentence } from './checksum.ts'
import { parseGGA } from './parseGGA.ts'
import { parseRMC } from './parseRMC.ts'
import { parseGSA } from './parseGSA.ts'
import { parseGSV } from './parseGSV.ts'
import type { ParseResult } from './types.ts'

export function parse(sentence: string): ParseResult {
  const body = verifySentence(sentence)
  if (body === null) {
    return { ok: false, error: { reason: 'invalid envelope or checksum', sentence } }
  }
  const fields = body.split(',')
  const header = fields[0]
  if (!header || header.length < 5) {
    return { ok: false, error: { reason: 'invalid header', sentence } }
  }
  const kind = header.slice(2)
  const rest = fields.slice(1)
  switch (kind) {
    case 'GGA': {
      const data = parseGGA(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GGA fields', sentence } }
      return { ok: true, value: { kind: 'GGA', data } }
    }
    case 'RMC': {
      const data = parseRMC(rest)
      if (!data) return { ok: false, error: { reason: 'malformed RMC fields', sentence } }
      return { ok: true, value: { kind: 'RMC', data } }
    }
    case 'GSA': {
      const data = parseGSA(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GSA fields', sentence } }
      return { ok: true, value: { kind: 'GSA', data } }
    }
    case 'GSV': {
      const data = parseGSV(rest)
      if (!data) return { ok: false, error: { reason: 'malformed GSV fields', sentence } }
      return { ok: true, value: { kind: 'GSV', data } }
    }
    default:
      return { ok: false, error: { reason: `unknown sentence kind: ${kind}`, sentence } }
  }
}
