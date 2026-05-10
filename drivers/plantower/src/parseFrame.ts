import type { Reading, CompactReading, RawReading, ParseResult } from './types.ts'

const FRAME_LENGTHS = new Set([20, 28])

export function parseFrame(buf: Buffer): ParseResult {
  if (buf.length < 4) {
    return { ok: false, error: { reason: `buffer too short: ${buf.length}` } }
  }
  if (buf[0] !== 0x42 || buf[1] !== 0x4D) {
    return { ok: false, error: { reason: 'invalid start bytes' } }
  }
  const frameLength = buf.readUInt16BE(2)
  const totalLen = 4 + frameLength
  if (buf.length < totalLen) {
    return { ok: false, error: { reason: `buffer too short: have ${buf.length}, need ${totalLen}` } }
  }
  const relevant = buf.subarray(0, totalLen)
  let sum = 0
  for (let i = 0; i < relevant.length - 2; i++) sum += relevant[i]
  const expectedChecksum = relevant.readUInt16BE(relevant.length - 2)
  const checksumOk = (sum & 0xFFFF) === expectedChecksum
  if (!checksumOk) {
    return { ok: false, error: { reason: 'checksum mismatch' } }
  }
  if (!FRAME_LENGTHS.has(frameLength)) {
    return { ok: false, error: { reason: `unexpected frame length: ${frameLength}` } }
  }
  const wordCount = (frameLength - 2) / 2
  const words: number[] = []
  for (let i = 0; i < wordCount; i++) {
    words.push(relevant.readUInt16BE(4 + i * 2))
  }
  if (frameLength === 28) {
    const data: Reading = {
      pm1_0Cf1: words[0],
      pm2_5Cf1: words[1],
      pm10Cf1: words[2],
      pm1_0: words[3],
      pm2_5: words[4],
      pm10: words[5],
      particles0_3: words[6],
      particles0_5: words[7],
      particles1_0: words[8],
      particles2_5: words[9],
      particles5_0: words[10],
      particles10: words[11],
    }
    const raw: RawReading = { model: 'PMS5003', frameLength, words, checksumOk: true }
    return { ok: true, kind: 'full', data, raw }
  }
  const data: CompactReading = {
    pm1_0Cf1: words[0],
    pm2_5Cf1: words[1],
    pm10Cf1: words[2],
    pm1_0: words[3],
    pm2_5: words[4],
    pm10: words[5],
  }
  const raw: RawReading = { model: 'PMS3003', frameLength, words, checksumOk: true }
  return { ok: true, kind: 'compact', data, raw }
}
