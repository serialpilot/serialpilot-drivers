const ERROR_MESSAGES: Record<number, string> = {
  1: 'Expected G-code letter not found',
  2: 'Bad number format in G-code',
  3: 'Invalid statement after $',
  4: 'Negative value where positive required',
  5: 'Homing not enabled in settings',
  6: 'Minimum step pulse must be > 0',
  7: 'EEPROM read fail; defaults loaded',
  8: 'Grbl is not idle',
  9: 'G-code locked while in alarm or jog state',
  20: 'Unsupported or invalid G-code command',
  21: 'More than one G-code command per modal group in block',
  22: 'Feed rate has not been set',
  23: 'G-code command requires an integer value',
  24: 'Two G-code commands attempted to use axis words at the same time',
  25: 'Repeated G-code word found in block',
  26: 'No axis words found in command block',
  27: 'Line number value is invalid',
  33: 'G-code command in motion mode is not allowed',
}

export function errorMessage(code: number): string {
  return ERROR_MESSAGES[code] ?? `Unknown error ${code}`
}
