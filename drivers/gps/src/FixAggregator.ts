import type { Fix, Gga, Rmc } from './types.ts'

export interface FixAggregatorOptions {
  windowMs?: number
  clock?: () => number
}

export class FixAggregator {
  #windowMs: number
  #clock: () => number
  #lastGga: { at: number; data: Gga } | null = null
  #lastRmc: { at: number; data: Rmc } | null = null

  constructor(opts: FixAggregatorOptions = {}) {
    this.#windowMs = opts.windowMs ?? 1000
    this.#clock = opts.clock ?? Date.now
  }

  pushGga(g: Gga): Fix | null {
    this.#lastGga = { at: this.#clock(), data: g }
    return this.#tryEmit()
  }

  pushRmc(r: Rmc): Fix | null {
    this.#lastRmc = { at: this.#clock(), data: r }
    return this.#tryEmit()
  }

  #tryEmit(): Fix | null {
    if (!this.#lastGga || !this.#lastRmc) return null
    const ageDiff = Math.abs(this.#lastGga.at - this.#lastRmc.at)
    if (ageDiff > this.#windowMs) return null
    const g = this.#lastGga.data
    const r = this.#lastRmc.data
    if (g.fixQuality === 0 || g.lat === null || g.lon === null) return null
    if (!r.active) return null
    const fix: Fix = {
      lat: g.lat,
      lon: g.lon,
      altMeters: g.altMeters,
      speedKnots: r.speedKnots,
      heading: r.heading,
      sats: g.sats,
      hdop: g.hdop,
      time: g.time ?? r.time ?? new Date(this.#clock()),
    }
    this.#lastGga = null
    this.#lastRmc = null
    return fix
  }
}
