export enum FunctionCode {
  ReadHoldingRegisters = 0x03,
  ReadInputRegisters = 0x04,
  WriteSingleRegister = 0x06,
  WriteMultipleRegisters = 0x10,
}

export type ModbusErrorCode
  = | 'EXCEPTION'
    | 'CRC_MISMATCH'
    | 'ADDRESS_MISMATCH'
    | 'FUNCTION_MISMATCH'
    | 'TIMEOUT'
    | 'CLOSED'
    | 'WRITE_FAILED'
    | 'INVALID_RESPONSE'

export interface ModbusError extends Error {
  code: ModbusErrorCode
  /** Slave-reported exception code; present only when `code === 'EXCEPTION'`. */
  exceptionCode?: number
}

export function makeModbusError(
  code: ModbusErrorCode,
  message: string,
  exceptionCode?: number,
): ModbusError {
  const err = new Error(message) as ModbusError
  err.code = code
  if (exceptionCode !== undefined) err.exceptionCode = exceptionCode
  return err
}
