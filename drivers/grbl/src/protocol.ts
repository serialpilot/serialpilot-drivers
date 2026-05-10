import { parseStatus } from './parseStatus.ts'
import { alarmMessage } from './alarms.ts'
import { errorMessage } from './errors.ts'
import type { ClassifiedLine } from './types.ts'

export function classify(line: string): ClassifiedLine {
  if (line === 'ok') return { kind: 'ok' }
  if (line.startsWith('error:')) {
    const n = Number(line.slice(6))
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { kind: 'unknown', line }
    return { kind: 'error', code: n, message: errorMessage(n) }
  }
  if (line.startsWith('ALARM:')) {
    const n = Number(line.slice(6))
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { kind: 'unknown', line }
    return { kind: 'alarm', code: n, message: alarmMessage(n) }
  }
  if (line.startsWith('<') && line.endsWith('>')) {
    const data = parseStatus(line)
    if (!data) return { kind: 'unknown', line }
    return { kind: 'status', data }
  }
  if (line.startsWith('[MSG:') && line.endsWith(']')) {
    return { kind: 'feedback', message: line.slice(5, -1) }
  }
  return { kind: 'unknown', line }
}
