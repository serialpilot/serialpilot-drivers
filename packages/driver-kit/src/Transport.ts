export interface Transport {
  readonly isOpen: boolean
  open(): Promise<void>
  close(): Promise<void>
  write(data: Uint8Array | string): Promise<void>
  on(event: 'data', listener: (chunk: Buffer) => void): this
  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'close', listener: () => void): this
  off(event: string, listener: (...args: unknown[]) => void): this
}
