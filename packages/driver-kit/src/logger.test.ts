import { expect } from 'chai'
import { createLogger } from './logger.ts'

describe('createLogger', () => {
  it('returns a callable logger', () => {
    const log = createLogger('test')
    expect(log).to.be.a('function')
  })

  it('namespaces under serialpilot:driver:', () => {
    const log = createLogger('grbl')
    expect(log.namespace).to.equal('serialpilot:driver:grbl')
  })

  it('exposes an enabled flag from debug', () => {
    const log = createLogger('whatever')
    expect(log).to.have.property('enabled')
  })
})
