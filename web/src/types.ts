export const SENSOR_IDS = ['S1', 'S2', 'S3'] as const
export type SensorId = (typeof SENSOR_IDS)[number]
export type Condition = 'normal' | 'warning' | 'possible_blockage' | 'critical'
export type SensorCondition = 'normal' | 'warning' | 'critical'
export type Scenario = 'normal' | 'rain' | 'blockage_s1_s2' | 'blockage_s2_s3' | 'critical'

export interface Reading {
  timestamp: string
  levels: Record<SensorId, number>
  rain_detected?: boolean
}

export interface Status extends Reading {
  sensor_states: Record<SensorId, SensorCondition>
  overall_state: Condition
  suspected_segment: string | null
  explanation: string
  stale: boolean
}

export interface Alert {
  timestamp: string
  severity: Exclude<Condition, 'normal'>
  segment: string | null
  explanation: string
}

export interface DashboardData {
  status: Status
  history: Reading[]
  alerts: Alert[]
}
