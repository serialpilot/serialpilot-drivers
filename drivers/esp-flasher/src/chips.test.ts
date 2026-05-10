import { expect } from 'chai'
import { CHIP_MAGIC_REG, identifyChip } from './chips.ts'

describe('chips', () => {
  it('exposes the magic register address', () => {
    expect(CHIP_MAGIC_REG).to.equal(0x40001000)
  })

  it('identifies ESP8266', () => {
    expect(identifyChip(0xFFF0C101)).to.deep.equal({ name: 'ESP8266', magic: 0xFFF0C101 })
  })

  it('identifies ESP32', () => {
    expect(identifyChip(0x00F01D83)).to.deep.equal({ name: 'ESP32', magic: 0x00F01D83 })
  })

  it('identifies ESP32-S2', () => {
    expect(identifyChip(0x000007C6)).to.deep.equal({ name: 'ESP32-S2', magic: 0x000007C6 })
  })

  it('identifies ESP32-S3', () => {
    expect(identifyChip(0x00000009)).to.deep.equal({ name: 'ESP32-S3', magic: 0x00000009 })
  })

  it('identifies ESP32-C3', () => {
    expect(identifyChip(0x6921506F)).to.deep.equal({ name: 'ESP32-C3', magic: 0x6921506F })
  })

  it('identifies ESP32-C6', () => {
    expect(identifyChip(0x2CE0806F)).to.deep.equal({ name: 'ESP32-C6', magic: 0x2CE0806F })
  })

  it('returns Unknown for unrecognized magic', () => {
    expect(identifyChip(0xDEADBEEF)).to.deep.equal({ name: 'Unknown', magic: 0xDEADBEEF })
  })
})
