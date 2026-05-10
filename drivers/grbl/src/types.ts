export type GrblState =
  | 'Idle' | 'Run' | 'Hold' | 'Jog' | 'Alarm' | 'Door' | 'Check' | 'Home' | 'Sleep'

export interface Vec3 { x: number, y: number, z: number }

export interface Status {
  state: GrblState | string
  mPos?: Vec3
  wPos?: Vec3
  wco?: Vec3
  feed?: number
  spindle?: number
  /** Planner buffer slots available */
  plannerAvail?: number
  /** RX buffer bytes available */
  rxAvail?: number
  /** Pin state (e.g. 'XYZ' for limits, 'P' for probe) */
  pins?: string
  override?: { feed: number, rapid: number, spindle: number }
}

export interface AlarmInfo { code: number, message: string }
export interface ErrorInfo { code: number, message: string }
export interface FeedbackInfo { message: string }
export interface ParseError { reason: string, line: string }

export type ClassifiedLine
  = | { kind: 'ok' }
    | { kind: 'error', code: number, message: string }
    | { kind: 'status', data: Status }
    | { kind: 'alarm', code: number, message: string }
    | { kind: 'feedback', message: string }
    | { kind: 'unknown', line: string }
