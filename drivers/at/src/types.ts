export interface AtResponse {
  /** Information lines between the command and the final result code. */
  lines: string[]
  /** 'OK' on success; 'ERROR' / '+CME ERROR: 13' / '+CMS ERROR: 22' on failure. */
  finalResult: string
}

export interface SignalStrength {
  /** Received Signal Strength Indication (raw 0-31, 99 = unknown). */
  rssi: number | null
  /** Bit Error Rate (raw 0-7, 99 = unknown). */
  ber: number | null
}

export type RegistrationStatus
  = | 'unregistered'
    | 'registered-home'
    | 'searching'
    | 'denied'
    | 'unknown'
    | 'registered-roaming'

export interface NetworkRegistration {
  status: RegistrationStatus
  /** Location Area Code (hex string), if reported. */
  lac?: string
  /** Cell ID (hex string), if reported. */
  cellId?: string
}

/**
 * Error code categories for `AtError.code`:
 * - 'ERROR' — modem responded with bare 'ERROR'
 * - 'CME:<n>' — `+CME ERROR: <n>` (extended equipment error)
 * - 'CMS:<n>' — `+CMS ERROR: <n>` (SMS error)
 * - 'TIMEOUT' — no final result within the configured timeout
 * - 'CLOSED' — device was closed while the command was in flight
 * - 'WRITE_FAILED' — transport.write() rejected mid-command
 * - 'PARSE_FAILED' — helper could not extract the expected value from the response
 */
export type AtErrorCode = string

export interface AtError extends Error {
  code: AtErrorCode
}

export function makeAtError(code: AtErrorCode, message: string): AtError {
  const err = new Error(message) as AtError
  err.code = code
  return err
}
