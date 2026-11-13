import type { Alert, DashboardData, Reading, Scenario, SensorCondition, SensorId, Status } from './types'
import { SENSOR_IDS } from './types'

type Levels = Record<SensorId, number>

const scenarios: Record<Scenario, {
  levels: Levels
  state: Status['overall_state']
  segment: string | null
  explanation: string
  rain: boolean
}> = {
  normal: {
    levels: { S1: 25, S2: 28, S3: 30 },
    state: 'normal', segment: null,
    explanation: 'All monitored points are within the normal range. Flow looks steady.', rain: false,
  },
  rain: {
    levels: { S1: 76, S2: 73, S3: 71 },
    state: 'warning', segment: null,
    explanation: 'Water is rising across the drain. Rainfall is detected; no localized blockage pattern is present.', rain: true,
  },
  blockage_s1_s2: {
    levels: { S1: 83, S2: 48, S3: 43 },
    state: 'possible_blockage', segment: 'S1–S2',
    explanation: 'S1 has stayed much higher than S2 for three readings. Inspect the section between S1 and S2.', rain: false,
  },
  blockage_s2_s3: {
    levels: { S1: 40, S2: 82, S3: 36 },
    state: 'possible_blockage', segment: 'S2–S3',
    explanation: 'S2 has stayed much higher than S3 for three readings. Inspect the section between S2 and S3.', rain: false,
  },
  critical: {
    levels: { S1: 42, S2: 94, S3: 34 },
    state: 'critical', segment: 'S2–S3',
    explanation: 'S2 is near overflow. A persistent S2–S3 difference suggests a possible restriction.', rain: false,
  },
}

function sensorState(level: number): SensorCondition {
  return level >= 90 ? 'critical' : level >= 70 ? 'warning' : 'normal'
}

function makeHistory(scenario: Scenario, now: number): Reading[] {
  const target = scenarios[scenario].levels
  const baseline: Levels = scenario === 'rain'
    ? { S1: 38, S2: 37, S3: 36 }
    : { S1: 25, S2: 27, S3: 29 }

  return Array.from({ length: 12 }, (_, index) => {
    const progress = (11 - index) / 11
    const levels = Object.fromEntries(SENSOR_IDS.map((id, sensorIndex) => {
      const wave = Math.sin((index + sensorIndex) * 1.7) * 1.5
      const value = baseline[id] + (target[id] - baseline[id]) * progress + wave
      return [id, Math.max(0, Math.min(100, Math.round(value)))]
    })) as Levels
    return {
      timestamp: new Date(now - index * 5000).toISOString(),
      levels,
      rain_detected: scenario === 'rain',
    }
  })
}

export function createMockData(scenario: Scenario): DashboardData {
  const now = Date.now()
  const config = scenarios[scenario]
  const history = makeHistory(scenario, now)
  const status: Status = {
    timestamp: history[0].timestamp,
    levels: config.levels,
    rain_detected: config.rain,
    sensor_states: {
      S1: sensorState(config.levels.S1),
      S2: sensorState(config.levels.S2),
      S3: sensorState(config.levels.S3),
    },
    overall_state: config.state,
    suspected_segment: config.segment,
    explanation: config.explanation,
    stale: false,
  }

  const alerts: Alert[] = config.state === 'normal' ? [] : [{
    timestamp: status.timestamp,
    severity: config.state,
    segment: config.segment,
    explanation: config.explanation,
  }]

  return { status, history, alerts }
}
