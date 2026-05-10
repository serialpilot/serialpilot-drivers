import { expect } from 'chai'
import { MockTransport } from '@serialpilot/driver-kit'
import { Gps } from './Gps.ts'
import type { Fix, Gsa, Gsv, ParseError } from './types.ts'

const GGA = '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47\r\n'
const RMC = '$GNRMC,083559.00,A,4717.11437,N,00833.91522,E,0.004,77.52,091202,,,A*49\r\n'
const GSA = '$GPGSA,A,3,04,05,,09,12,,,24,,,,,2.5,1.3,2.1*39\r\n'
const GSV = '$GPGSV,1,1,1,03,03,111,*79\r\n'

describe('Gps', () => {
  it('emits a fix when GGA + RMC arrive within the window', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t, fixWindowMs: 1000 })
    await gps.open()
    await gps.start()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    t.inject(Buffer.from(GGA))
    t.inject(Buffer.from(RMC))
    expect(fixes).to.have.length(1)
    expect(fixes[0].lat).to.be.closeTo(48.117, 0.01)
  })

  it('does not emit fixes when stop()ped', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    await gps.stop()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    t.inject(Buffer.from(GGA))
    t.inject(Buffer.from(RMC))
    expect(fixes).to.have.length(0)
  })

  it('emits a gsa event for GSA sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const gsas: Gsa[] = []
    gps.on('gsa', g => gsas.push(g))
    t.inject(Buffer.from(GSA))
    expect(gsas).to.have.length(1)
    expect(gsas[0].fixType).to.equal(3)
  })

  it('emits a gsv event for GSV sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const gsvs: Gsv[] = []
    gps.on('gsv', g => gsvs.push(g))
    t.inject(Buffer.from(GSV))
    expect(gsvs).to.have.length(1)
    expect(gsvs[0].satsInView).to.equal(1)
  })

  it('emits parse-error and never throws on bad sentences', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const errors: ParseError[] = []
    gps.on('parse-error', e => errors.push(e))
    t.inject(Buffer.from('$GPGGA,bad-sentence-no-checksum\r\n'))
    expect(errors).to.have.length(1)
  })

  it('handles fragmented chunks across multiple inject() calls', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const fixes: Fix[] = []
    gps.on('fix', f => fixes.push(f))
    const all = GGA + RMC
    t.inject(Buffer.from(all.slice(0, 10)))
    t.inject(Buffer.from(all.slice(10, 50)))
    t.inject(Buffer.from(all.slice(50)))
    expect(fixes).to.have.length(1)
  })

  it('discards a buffered partial line on stop()', async () => {
    const t = new MockTransport()
    const gps = new Gps({ transport: t })
    await gps.open()
    await gps.start()
    const errors: ParseError[] = []
    gps.on('parse-error', e => errors.push(e))
    // Inject a partial line (no terminator) — buffered, not parsed.
    t.inject(Buffer.from('$GPGGA,leftover-without-terminator'))
    await gps.stop()
    await gps.start()
    // The remainder of an unrelated line arrives — without clear(), the buffered
    // garbage would prepend, producing a parse-error. With clear(), this is just
    // a fresh, valid sentence and no parse-error is emitted.
    t.inject(Buffer.from(GGA))
    expect(errors).to.deep.equal([])
  })
})
