import { expect } from 'chai'
import { errorMessage } from './errors.ts'

describe('errorMessage', () => {
  it('returns canonical messages for common errors', () => {
    expect(errorMessage(1)).to.match(/letter|gcode/i)
    expect(errorMessage(9)).to.match(/lock/i)
    expect(errorMessage(20)).to.match(/unsupported/i)
  })
  it('falls back to a generic message', () => {
    expect(errorMessage(999)).to.match(/unknown.*999/i)
  })
})
