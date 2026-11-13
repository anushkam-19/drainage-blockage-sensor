import type { Alert, DashboardData, Reading, Scenario, Status } from './types'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '')

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { Accept: 'application/json', ...options?.headers },
    })
  } catch {
    throw new Error(`Cannot reach the API at ${API_BASE_URL}. Start the API or switch to demo preview.`)
  }

  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.json() as { detail?: string }
      if (typeof body.detail === 'string') detail = `: ${body.detail}`
    } catch {
      // A non-JSON error still has a useful HTTP status.
    }
    throw new Error(`API request failed (${response.status})${detail}`)
  }

  return response.json() as Promise<T>
}

export async function getDashboardData(): Promise<DashboardData> {
  const [status, history, alerts] = await Promise.all([
    request<Status>('/api/status'),
    request<Reading[]>('/api/history?limit=50'),
    request<Alert[]>('/api/alerts?limit=50'),
  ])
  return { status, history, alerts }
}

export async function triggerScenario(scenario: Scenario): Promise<void> {
  await request<unknown>('/api/demo/scenario', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario }),
  })
}
