export interface Fix {
  /** Latitude, decimal degrees, north positive */
  lat: number
  /** Longitude, decimal degrees, east positive */
  lon: number
  /** Altitude above mean sea level, meters; null if not reported */
  altMeters: number | null
  /** Speed over ground, knots */
  speedKnots: number | null
  /** Course over ground, degrees true */
  heading: number | null
  /** Number of satellites used in fix */
  sats: number | null
  /** Horizontal dilution of precision */
  hdop: number | null
  /** UTC time of the fix */
  time: Date
}

export interface Gga {
  time: Date | null
  lat: number | null
  lon: number | null
  fixQuality: number
  sats: number | null
  hdop: number | null
  altMeters: number | null
  geoidSepMeters: number | null
}

export interface Rmc {
  time: Date | null
  active: boolean
  lat: number | null
  lon: number | null
  speedKnots: number | null
  heading: number | null
  date: Date | null
}

export interface Gsa {
  mode: 'A' | 'M' | null
  fixType: 1 | 2 | 3 | null
  prns: number[]
  pdop: number | null
  hdop: number | null
  vdop: number | null
}

export interface Gsv {
  totalMessages: number
  messageNumber: number
  satsInView: number
  satellites: { prn: number, elevation: number | null, azimuth: number | null, snr: number | null }[]
}

export type ParsedSentence
  = | { kind: 'GGA', data: Gga }
    | { kind: 'RMC', data: Rmc }
    | { kind: 'GSA', data: Gsa }
    | { kind: 'GSV', data: Gsv }

export interface ParseError {
  reason: string
  sentence: string
}

export type ParseResult
  = | { ok: true, value: ParsedSentence }
    | { ok: false, error: ParseError }
