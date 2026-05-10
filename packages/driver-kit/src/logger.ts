import debug from 'debug'

export type Logger = debug.Debugger

export function createLogger(name: string): Logger {
  return debug(`serialpilot:driver:${name}`)
}
