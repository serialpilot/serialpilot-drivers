const ALARM_MESSAGES: Record<number, string> = {
  1: 'Hard limit triggered',
  2: 'Soft limit alarm',
  3: 'Reset while in motion',
  4: 'Probe fail (no contact)',
  5: 'Probe fail (initial state)',
  6: 'Homing fail (reset during)',
  7: 'Homing fail (safety door)',
  8: 'Homing fail (cycle pull-off)',
  9: 'Homing fail (no limit switches)',
  10: 'Homing fail (could not find limit)',
}

export function alarmMessage(code: number): string {
  return ALARM_MESSAGES[code] ?? `Unknown alarm ${code}`
}
