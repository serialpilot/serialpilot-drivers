export { ModbusRtuMaster } from './ModbusRtuMaster.ts'
export type { ModbusRtuMasterOptions } from './ModbusRtuMaster.ts'
export { ModbusRequestQueue } from './ModbusRequestQueue.ts'
export type { ModbusRequestQueueOptions, RequestOptions } from './ModbusRequestQueue.ts'
export { FrameAccumulator } from './FrameAccumulator.ts'
export {
  encodeReadHolding,
  encodeReadInput,
  encodeWriteSingle,
  encodeWriteMultiple,
  parseResponse,
  decodeReadResponse,
} from './frames.ts'
export type { RequestEncoded, ParsedResponse } from './frames.ts'
export { crc16Modbus, appendCrc, verifyCrc } from './crc.ts'
export { FunctionCode, makeModbusError } from './types.ts'
export type { ModbusError, ModbusErrorCode } from './types.ts'
