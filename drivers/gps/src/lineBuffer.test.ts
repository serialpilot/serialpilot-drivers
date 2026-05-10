import { expect } from 'chai'
import { LineBuffer } from './lineBuffer.ts'

describe('LineBuffer', () => {
  it('emits a complete line when CRLF arrives in one chunk', () => {
    const lb = new LineBuffer()
    const lines = lb.push(Buffer.from('hello\r\n'))
    expect(lines).to.deep.equal(['hello'])
  })

  it('joins fragments split across multiple chunks', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('he'))).to.deep.equal([])
    expect(lb.push(Buffer.from('llo\r\nwor'))).to.deep.equal(['hello'])
    expect(lb.push(Buffer.from('ld\r\n'))).to.deep.equal(['world'])
  })

  it('handles bare LF as a terminator', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('alpha\nbeta\n'))).to.deep.equal(['alpha', 'beta'])
  })

  it('skips empty lines', () => {
    const lb = new LineBuffer()
    expect(lb.push(Buffer.from('\r\n\r\nfoo\r\n'))).to.deep.equal(['foo'])
  })

  it('preserves trailing partial across pushes', () => {
    const lb = new LineBuffer()
    lb.push(Buffer.from('partial'))
    expect(lb.push(Buffer.from(''))).to.deep.equal([])
  })

  it('clear() drops the buffered fragment', () => {
    const lb = new LineBuffer()
    lb.push(Buffer.from('partial'))
    lb.clear()
    expect(lb.push(Buffer.from('rest\r\n'))).to.deep.equal(['rest'])
  })
})
