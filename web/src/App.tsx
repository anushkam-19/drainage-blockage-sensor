import { useEffect, useState } from 'react'
import { API_BASE_URL, getDashboardData, triggerScenario } from './api'
import { createMockData } from './mock'
import { SENSOR_IDS, type Alert, type Condition, type DashboardData, type Reading, type Scenario, type SensorId } from './types'

type Mode = 'live' | 'demo'

const sensorMeta: Record<SensorId, { name: string; position: string; color: string }> = {
  S1: { name: 'Inlet', position: 'Beginning of drain', color: '#2a9d8f' },
  S2: { name: 'Midpoint', position: 'Middle of drain', color: '#e4a84a' },
  S3: { name: 'Outlet', position: 'End of drain', color: '#6586c8' },
}

const scenarioOptions: { id: Scenario; label: string; description: string }[] = [
  { id: 'normal', label: 'Normal flow', description: 'Steady levels' },
  { id: 'rain', label: 'Heavy rain', description: 'Levels rise together' },
  { id: 'blockage_s1_s2', label: 'Blockage · S1–S2', description: 'High upstream level' },
  { id: 'blockage_s2_s3', label: 'Blockage · S2–S3', description: 'High middle level' },
  { id: 'critical', label: 'Critical level', description: 'Overflow risk' },
]

function displayCondition(state: Condition | 'stale'): string {
  return ({ normal: 'Normal', warning: 'Warning', possible_blockage: 'Possible blockage', critical: 'Critical alert', stale: 'Data stale' })[state]
}

function formatTime(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatDateTime(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

function Icon({ name, size = 20 }: { name: 'grid' | 'activity' | 'bell' | 'refresh' | 'arrow' | 'droplet' | 'check' | 'alert' | 'cloud' | 'clock'; size?: number }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    activity: <><path d="M3 12h4l3-7 4 14 3-7h4" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" /><path d="M10 21h4" /></>,
    refresh: <><path d="M20 7v5h-5" /><path d="M4 17v-5h5" /><path d="M5.5 9A7 7 0 0 1 18 7l2 5M4 12l2 5a7 7 0 0 0 12.5-2" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    droplet: <><path d="M12 2s-7 7.5-7 12a7 7 0 0 0 14 0c0-4.5-7-12-7-12Z" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    alert: <><path d="M12 3 2 21h20L12 3Z" /><path d="M12 9v5m0 4h.01" /></>,
    cloud: <><path d="M7 18a5 5 0 0 1-.2-10 6 6 0 0 1 11.5 1.5A4.3 4.3 0 0 1 18 18H7Z" /><path d="m9 20-1 2m5-2-1 2m5-2-1 2" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function TrendChart({ readings }: { readings: Reading[] }) {
  const ordered = [...readings].reverse().slice(-18)
  if (!ordered.length) return <div className="empty-chart">Readings will appear here when data arrives.</div>

  const width = 640
  const height = 195
  const top = 14
  const bottom = 170
  const left = 12
  const right = 628
  const x = (index: number) => left + (ordered.length === 1 ? 0 : index * (right - left) / (ordered.length - 1))
  const y = (level: number) => bottom - level * (bottom - top) / 100
  const path = (id: SensorId) => ordered.map((reading, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(reading.levels[id]).toFixed(1)}`).join(' ')

  return <div className="chart-scroll">
    <svg className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Water level history for sensors S1, S2, and S3">
      {[0, 25, 50, 75, 100].map(level => <g key={level}>
        <line x1={left} x2={right} y1={y(level)} y2={y(level)} className="chart-grid" />
        <text x={right} y={y(level) - 5} textAnchor="end" className="chart-label">{level}%</text>
      </g>)}
      <rect x={left} y={y(100)} width={right - left} height={y(90) - y(100)} className="chart-critical-zone" />
      {SENSOR_IDS.map(id => <g key={id}>
        <path d={path(id)} fill="none" stroke={sensorMeta[id].color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x(ordered.length - 1)} cy={y(ordered[ordered.length - 1].levels[id])} r="5" fill={sensorMeta[id].color} stroke="white" strokeWidth="2" />
      </g>)}
    </svg>
    <div className="chart-times"><span>{formatTime(ordered[0].timestamp)}</span><span>{formatTime(ordered[ordered.length - 1].timestamp)}</span></div>
  </div>
}

function SensorCard({ id, level, state, index }: { id: SensorId; level?: number; state?: string; index: number }) {
  const meta = sensorMeta[id]
  const validLevel = typeof level === 'number' && Number.isFinite(level) ? Math.max(0, Math.min(100, level)) : null
  const displayState = state === 'critical' || state === 'warning' || state === 'normal' ? state : 'normal'
  return <article className={`sensor-card sensor-card-${displayState}`}>
    <div className="sensor-card-head"><span className="sensor-index">0{index + 1} / SENSOR</span><span className="sensor-icon"><Icon name="droplet" size={18} /></span></div>
    <div className="sensor-heading"><div><h3>{meta.name}</h3><p>{meta.position}</p></div><span className="sensor-id">{id}</span></div>
    <div className="sensor-reading"><strong>{validLevel === null ? '—' : Math.round(validLevel)}</strong><span>%</span><span className="reading-label">water level</span></div>
    <div className="level-track" role="meter" aria-label={`${id} water level`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={validLevel ?? undefined}>
      <span style={{ width: `${validLevel ?? 0}%` }} />
    </div>
    <div className="sensor-footer"><span className={`tiny-state tiny-${displayState}`}><span />{validLevel === null ? 'No reading' : displayCondition(displayState)}</span><span>Capacity used</span></div>
  </article>
}

function AlertRow({ alert }: { alert: Alert }) {
  return <div className="alert-row">
    <span className={`alert-icon alert-icon-${alert.severity}`}><Icon name={alert.severity === 'critical' ? 'alert' : 'activity'} size={18} /></span>
    <div className="alert-copy"><strong>{displayCondition(alert.severity)}</strong><p>{alert.explanation}</p></div>
    <div className="alert-meta"><span>{alert.segment || 'Entire drain'}</span><time dateTime={alert.timestamp}>{formatDateTime(alert.timestamp)}</time></div>
  </div>
}

export default function App() {
  const [mode, setMode] = useState<Mode>(import.meta.env.VITE_USE_MOCKS === 'true' ? 'demo' : 'live')
  const [data, setData] = useState<DashboardData | null>(() => import.meta.env.VITE_USE_MOCKS === 'true' ? createMockData('normal') : null)
  const [scenario, setScenario] = useState<Scenario>('normal')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [runningScenario, setRunningScenario] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (mode === 'demo') {
      setData(createMockData(scenario))
      setError(null)
      setLoading(false)
      return
    }

    let active = true
    let inFlight = false
    if (!data) setLoading(true)
    async function refresh() {
      if (inFlight) return
      inFlight = true
      try {
        const next = await getDashboardData()
        if (active) { setData(next); setError(null) }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load monitoring data.')
      } finally {
        if (active) setLoading(false)
        inFlight = false
      }
    }

    void refresh()
    const timer = window.setInterval(() => void refresh(), 4000)
    return () => { active = false; window.clearInterval(timer) }
    // data is intentionally omitted: changing readings must not restart the polling timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, reloadKey])

  async function runScenario(next: Scenario) {
    setScenario(next)
    if (mode === 'demo') {
      setData(createMockData(next))
      return
    }
    setRunningScenario(true)
    setError(null)
    try {
      await triggerScenario(next)
      setReloadKey(value => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not run the scenario.')
    } finally {
      setRunningScenario(false)
    }
  }

  function switchMode() {
    if (mode === 'demo') setData(null)
    setError(null)
    setMode(current => current === 'live' ? 'demo' : 'live')
  }

  const status = data?.status
  const isStale = mode === 'live' && Boolean(status && (status.stale || Date.now() - new Date(status.timestamp).getTime() > 60_000))
  const overall = isStale ? 'stale' : status?.overall_state || 'normal'
  const disconnected = mode === 'live' && Boolean(error)
  const recentAlerts = data?.alerts || []

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#overview" aria-label="Flowline overview"><span className="brand-mark"><span /><span /><span /></span><span>flowline<span className="brand-period">.</span></span></a>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Main navigation">
        <a className="nav-active" href="#overview"><Icon name="grid" size={18} />Overview</a>
        <a href="#levels"><Icon name="activity" size={18} />Live readings</a>
        <a href="#alerts"><Icon name="bell" size={18} />Alert history{recentAlerts.length > 0 && <span className="nav-count">{recentAlerts.length}</span>}</a>
      </nav>
      <div className="sidebar-bottom">
        <div className="site-card"><span className="site-card-icon"><Icon name="droplet" size={20} /></span><strong>Prototype channel</strong><p>3 monitoring points<br />100 m drain section</p><span className="site-card-line" /></div>
        <div className="sidebar-footer">SMART DRAINAGE / 2026</div>
      </div>
    </aside>

    <main className="main-content" id="overview">
      <header className="topbar"><div className="breadcrumb">Monitoring <span>/</span> <strong>Overview</strong></div><div className="topbar-right"><span className="topbar-time"><Icon name="clock" size={15} />{formatTime(status?.timestamp)}</span><button className="icon-button" onClick={() => mode === 'demo' ? setData(createMockData(scenario)) : setReloadKey(value => value + 1)} aria-label="Refresh readings" title="Refresh readings"><Icon name="refresh" size={18} /></button><span className="avatar">DS</span></div></header>

      <div className="page-content">
        <div className="page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> DRAINAGE INTELLIGENCE</div><h1>Monitoring overview<span className="heading-dot">.</span></h1><p>A clear view of every section, before water becomes a problem.</p></div><div className="intro-actions"><span className={`connection-badge ${disconnected ? 'connection-offline' : ''}`}><span />{mode === 'demo' ? 'DEMO PREVIEW' : disconnected ? 'API OFFLINE' : loading ? 'CONNECTING' : 'LIVE MONITORING'}</span><button className="mode-button" onClick={switchMode}>{mode === 'live' ? 'Open demo preview' : 'Connect live API'} <Icon name="arrow" size={16} /></button></div></div>

        {error && <div className="error-banner" role="alert"><Icon name="alert" size={19} /><div><strong>Connection issue</strong><span>{error}</span></div>{mode === 'live' && <button onClick={() => setMode('demo')}>Use demo preview</button>}</div>}

        <section className={`hero hero-${overall}`} aria-label="Current drain status"><div className="hero-left"><div className="hero-kicker"><span className="hero-live-dot" /> SYSTEM STATUS <span className="hero-divider">/</span> {mode === 'demo' ? 'SIMULATED DATA' : isStale ? 'LAST KNOWN DATA' : 'REAL-TIME DATA'}</div><div className="hero-title-row"><div className="hero-symbol"><Icon name={overall === 'normal' ? 'check' : overall === 'stale' ? 'clock' : 'alert'} size={27} /></div><div><span className="hero-overline">CURRENT CONDITION</span><h2>{status ? displayCondition(overall) : loading ? 'Connecting…' : 'Awaiting data'}</h2></div></div><p className="hero-explanation">{status?.explanation || 'Connect the API or open demo preview to see live monitoring information.'}</p><div className="hero-details"><div><span>LIKELY LOCATION</span><strong>{status?.suspected_segment ? `Between ${status.suspected_segment.replace('–', ' and ').replace('-', ' and ')}` : 'No localized restriction'}</strong></div><div><span>LAST READING</span><strong>{formatDateTime(status?.timestamp)}</strong></div></div></div><div className="hero-right"><div className="hero-diagram-title">CHANNEL PROFILE <span>100 M</span></div><div className="channel-line"><span /><span /><span /></div><div className="channel-points">{SENSOR_IDS.map(id => <div key={id}><span>{id}</span><strong>{status ? `${Math.round(status.levels[id])}%` : '—'}</strong></div>)}</div><div className="channel-caption">INLET <Icon name="arrow" size={15} /> OUTLET</div></div></section>

        <section id="levels" className="section-block"><div className="section-heading"><div><span className="section-kicker">01 / WATER LEVELS</span><h2>Live sensor readings</h2></div><span className="section-note"><span className="note-dot" /> {status ? `Updated ${formatTime(status.timestamp)}` : 'Waiting for readings'}</span></div><div className="sensor-grid">{SENSOR_IDS.map((id, index) => <SensorCard key={id} id={id} index={index} level={status?.levels[id]} state={status?.sensor_states?.[id]} />)}</div></section>

        <div className="lower-grid"><section className="panel trend-panel"><div className="panel-head"><div><span className="section-kicker">02 / HISTORY</span><h2>Level trends</h2></div><span className="panel-subtitle">Recent readings</span></div><div className="chart-legend">{SENSOR_IDS.map(id => <span key={id}><i style={{ background: sensorMeta[id].color }} />{id} · {sensorMeta[id].name}</span>)}</div><TrendChart readings={data?.history || []} /><div className="trend-footer"><span><Icon name="activity" size={16} /> Three-point monitoring</span><span>0–100% of drain depth</span></div></section>

          <section className="panel scenario-panel"><div className="panel-head"><div><span className="section-kicker">03 / TEST THE SYSTEM</span><h2>Scenario lab</h2></div><span className="scenario-flask">◈</span></div><p className="scenario-description">Simulate different drain conditions and see how the dashboard responds.</p><div className="scenario-list">{scenarioOptions.map(option => <button key={option.id} disabled={runningScenario} className={`scenario-option ${scenario === option.id ? 'scenario-selected' : ''}`} onClick={() => void runScenario(option.id)}><span className="scenario-radio"><span /></span><span className="scenario-copy"><strong>{option.label}</strong><small>{option.description}</small></span><Icon name="arrow" size={16} /></button>)}</div><div className="scenario-footer"><Icon name="cloud" size={18} /><span>{mode === 'demo' ? 'Local preview · no API required' : `Sends a scenario to ${API_BASE_URL}`}</span></div></section></div>

        <section id="alerts" className="panel alerts-panel"><div className="panel-head"><div><span className="section-kicker">04 / EVENTS</span><h2>Recent alerts</h2></div><span className="alert-count">{recentAlerts.length} {recentAlerts.length === 1 ? 'event' : 'events'}</span></div>{recentAlerts.length ? <div className="alert-list">{recentAlerts.slice(0, 5).map((alert, index) => <AlertRow key={`${alert.timestamp}-${index}`} alert={alert} />)}</div> : <div className="empty-alerts"><span><Icon name="check" size={21} /></span><div><strong>All clear for now</strong><p>Warnings and critical events will appear here.</p></div></div>}</section>

        <footer className="page-footer"><span>FLOWLINE / SMART DRAINAGE MONITORING</span><span>{mode === 'demo' ? 'Preview data' : 'Connected to local API'} · Levels are estimates, not a precise blockage location</span></footer>
      </div>
    </main>
  </div>
}
