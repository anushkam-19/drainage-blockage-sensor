# Flowline dashboard

React, TypeScript, and Vite frontend for the smart drainage prototype. The dashboard shows three water-level sensors, an overall condition, a suspected drain segment, recent trends, alerts, and scenario controls.

## Run locally

Requires Node.js and npm.

```powershell
cd web
npm install
Copy-Item .env.example .env.local
npm run dev
```

On Windows PowerShell installations that block the `npm.ps1` shim, use `npm.cmd` in the commands above. Open the URL printed by Vite, usually `http://localhost:5173`.

The default mode calls the API at `http://localhost:8000`. Set `VITE_API_BASE_URL` in `.env.local` if the API runs elsewhere. The API needs to allow CORS from the Vite origin.

To work without the API, click **Open demo preview** in the dashboard or set `VITE_USE_MOCKS=true` in `.env.local` before starting Vite. Demo preview runs entirely in the browser. The live mode always calls the API; it never silently substitutes mock data for a failed request.

## Expected API responses

These examples give the API owner exact field names for frontend integration. The endpoint list and detection rules are in the root `implementation.md`.

`GET /api/status`:

```json
{
  "timestamp": "2026-11-13T10:30:00Z",
  "levels": { "S1": 40, "S2": 82, "S3": 36 },
  "rain_detected": false,
  "sensor_states": { "S1": "normal", "S2": "warning", "S3": "normal" },
  "overall_state": "possible_blockage",
  "suspected_segment": "S2-S3",
  "explanation": "S2 has stayed much higher than S3 for three readings.",
  "stale": false
}
```

`GET /api/history?limit=50` returns an array, newest first:

```json
[{ "timestamp": "2026-11-13T10:30:00Z", "levels": { "S1": 40, "S2": 82, "S3": 36 }, "rain_detected": false }]
```

`GET /api/alerts?limit=50` returns an array, newest first:

```json
[{ "timestamp": "2026-11-13T10:30:00Z", "severity": "possible_blockage", "segment": "S2-S3", "explanation": "Inspect the section between S2 and S3." }]
```

`POST /api/demo/scenario` accepts `{ "scenario": "normal" }`. Options are `normal`, `rain`, `blockage_s1_s2`, `blockage_s2_s3`, and `critical`. The dashboard ignores the POST response and then refetches status, history, and alerts. A blockage demo must produce enough samples for the three-reading persistence rule to be visible.

Status values: `normal`, `warning`, `possible_blockage`, `critical`. Sensor states: `normal`, `warning`, `critical`. The frontend also shows a separate stale state when `stale` is true or the latest timestamp is more than 60 seconds old.

## Checks

```powershell
npm run build
```

Run the UI in demo preview and select all five scenarios. Confirm the three cards, overall status, suspected segment, chart, and alert list change. In live mode, confirm API errors are visible and that the dashboard recovers after the API starts.
