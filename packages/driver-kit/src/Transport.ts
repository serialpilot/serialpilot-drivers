export interface Transport {
  readonly isOpen: boolean
  open(): Promise<void>
  close(): Promise<void>
  write(data: Uint8Array | string): Promise<void>
  on(event: 'data', listener: (chunk: Buffer) => void): this
  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'close', listener: () => void): this
  off(event: 'data', listener: (chunk: Buffer) => void): this
  off(event: 'error', listener: (err: Error) => void): this
  off(event: 'close', listener: () => void): this

  /**
   * Set modem control signals on the underlying serial port.
   * Optional — transports that aren't backed by a real serial port may omit it.
   * Drivers that need it should check `typeof transport.setSignals === 'function'` first.
   */
  setSignals?(opts: { dtr?: boolean, rts?: boolean }): Promise<void>
}
