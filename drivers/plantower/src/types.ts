export interface Reading {
  pm1_0Cf1: number
  pm2_5Cf1: number
  pm10Cf1: number
  pm1_0: number
  pm2_5: number
  pm10: number
  particles0_3: number
  particles0_5: number
  particles1_0: number
  particles2_5: number
  particles5_0: number
  particles10: number
}

export interface CompactReading {
  pm1_0Cf1: number
  pm2_5Cf1: number
  pm10Cf1: number
  pm1_0: number
  pm2_5: number
  pm10: number
}

export interface RawReading {
  model: 'PMS5003' | 'PMS1003' | 'PMS3003'
  frameLength: number
  words: number[]
  checksumOk: boolean
}

export interface ParseError {
  reason: string
}

export type ParseResult
  = | { ok: true, kind: 'full', data: Reading, raw: RawReading }
    | { ok: true, kind: 'compact', data: CompactReading, raw: RawReading }
    | { ok: false, error: ParseError }
