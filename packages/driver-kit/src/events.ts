export type DeviceState = 'closed' | 'opening' | 'open' | 'closing' | 'error'

export type BaseEventName = 'open' | 'close' | 'error' | 'state' | 'data'

export interface BaseEventPayloads {
  open: []
  close: []
  error: [error: Error]
  state: [state: DeviceState]
  data: [chunk: Buffer]
}

export interface DriverError extends Error {
  code: string
  cause?: unknown
}

export function makeDriverError(code: string, message: string, cause?: unknown): DriverError {
  const err = new Error(message) as DriverError
  err.code = code
  if (cause !== undefined) err.cause = cause
  return err
}
