# Smart drainage API

FastAPI backend for the software-only prototype. It accepts complete S1/S2/S3 water-level samples, stores them in SQLite, evaluates drain status, records alert transitions, and generates repeatable demo scenarios. No sensor hardware or cloud service is needed.

## Setup and run

Requires Python 3.11 or newer. From the repository's `api/` directory:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

On systems where `python` is available instead of `py`, use `python -m venv .venv`. Browse the generated API documentation at `http://localhost:8000/docs`. The default local SQLite file is `api/drain.db`; it is ignored by Git. Override it with the `DRAIN_DB_PATH` environment variable when needed.

The database starts with three normal demo samples only when it is first created, so the dashboard has an initial reading. Existing databases are never reseeded on restart. Clear the local database deliberately if you want a fresh demo (this deletes local readings and alerts).

## API contract

All endpoints use JSON. Levels are calibrated 0–100 percentages of drain depth, with 100 at the overflow edge. Timestamps must be ISO 8601 with a timezone and newer than the last accepted sample. A sample must contain all three sensors.

| Endpoint | Behavior |
| --- | --- |
| `POST /api/readings` | Accept a complete sample; returns computed status (201). Invalid payload: 422; old/duplicate timestamp: 409. |
| `GET /api/status` | Latest status with sensor states, overall state, suspected segment, explanation, and stale flag. |
| `GET /api/history?limit=50` | Latest readings, newest first; limit 1–200. |
| `GET /api/alerts?limit=50` | Status/segment change events, newest first; limit 1–200. |
| `POST /api/demo/scenario` | Insert three samples for a named scenario; returns final status. |

Example ingestion request:

```json
{
  "timestamp": "2026-11-13T10:30:00Z",
  "levels": { "S1": 40, "S2": 82, "S3": 36 },
  "rain_detected": false
}
```

Example status response after three S2–S3 difference samples:

```json
{
  "timestamp": "2026-11-13T10:30:00+00:00",
  "levels": { "S1": 40, "S2": 82, "S3": 36 },
  "rain_detected": false,
  "sensor_states": { "S1": "normal", "S2": "warning", "S3": "normal" },
  "overall_state": "possible_blockage",
  "suspected_segment": "S2-S3",
  "explanation": "A water-level difference persisted for three readings. Inspect the section between S2 and S3.",
  "stale": false
}
```

`GET /api/history` returns an array of objects with `timestamp`, `levels`, and `rain_detected`. `GET /api/alerts` returns an array of objects with `timestamp`, `severity`, `segment`, and `explanation`. Scenario names: `normal`, `rain`, `blockage_s1_s2`, `blockage_s2_s3`, `critical`. Call with `{ "scenario": "blockage_s2_s3" }`.

The demo thresholds are 70% warning, 90% critical, and a 25-point upstream/downstream difference sustained for three consecutive readings. Any critical level takes precedence. A status is stale after 60 seconds without a new sample. These are prototype values; they need field calibration before hardware use.

## Tests

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The tests cover both suspected segments, transient differences, rain, critical levels, input errors, alert deduplication, SQLite persistence, stale data, and development CORS.
