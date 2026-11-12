# Software implementation plan

## Goal and deadline

Build a working software prototype in **24 hours with two people**. It must accept three water-level readings, detect a possible blockage or overflow risk, show the latest status and history in a dashboard, and demonstrate the behavior without hardware. Hardware, ESP32 firmware, sensor wiring, LoRa, deployment to a cloud provider, and notifications to external authorities are outside this 24-hour scope. The API input is the future integration point for hardware.

The deliverable is a locally runnable application with a scripted/demo data source, documented startup commands, and a short test checklist. Use local time for the 24-hour schedule; record actual start and handoff times in `progress.md`.

## Architecture

```text
Demo scenario controls ──┐
                      ├──> FastAPI service ──> SQLite readings + alert history
Future ESP32 gateway ───┘          │
                                   ├──> detection rules
                                   └──> REST API <── React dashboard (polls every 2–5 s)
```

- `api/`: Python FastAPI service; input validation, SQLite storage, detection rules, demo scenarios, API tests. Use Python's built-in `sqlite3` and a local database file.
- `web/`: React + TypeScript + Vite dashboard; three sensor cards, system status, suspected segment, recent readings, alert history, demo controls, loading/error/stale states.
- `implementation.md`: agreed scope and API contract. Change it only after both people agree; one person applies the edit.
- `progress.md`: live handoff record. Each person edits only their assigned section.

Run both services locally. Configure the frontend API base URL through a Vite environment variable and enable development CORS in the API. Keep secrets out of the repository; the local demo should require none.

### Data and API contract — freeze during hour 1

Use fixed sensor IDs `S1` (beginning), `S2` (middle), and `S3` (end). A level is a calibrated **percentage of drain depth**, from 0 (empty) to 100 (overflow edge). For now, the demo and API clients supply these percentages. Each complete sample contains all three readings and an ISO 8601 timestamp. `rain_detected` is optional and defaults to `false`.

| Endpoint | Purpose | Minimal shape |
| --- | --- | --- |
| `POST /api/readings` | Ingest one complete sample | `{ "timestamp": "...", "levels": { "S1": 25, "S2": 72, "S3": 30 }, "rain_detected": false }` |
| `GET /api/status` | Latest computed state | Timestamp, levels, per-sensor state, overall state, suspected segment or `null`, explanation, stale flag |
| `GET /api/history?limit=50` | Recent readings | Array of timestamped samples, newest first |
| `GET /api/alerts?limit=50` | Warning/blockage/critical events | Array of timestamp, severity, segment, explanation |
| `POST /api/demo/scenario` | Produce repeatable demo samples | `{ "scenario": "normal" }`; options: `normal`, `rain`, `blockage_s1_s2`, `blockage_s2_s3`, `critical` |

Use JSON for every response. The API owner writes a small example response for each endpoint in `api/README.md` before frontend integration. If the contract changes, update that file and notify the other person before implementing the change. The frontend may use local mock responses matching the contract during parallel work, but its final dashboard must call the API.

### Detection rules for the prototype

Implement the rules as pure functions so they can be tested separately from FastAPI and SQLite. These numbers are **demo thresholds**, not claims of field accuracy:

1. Validate that all three levels are present, numeric, and within 0–100. Reject malformed or out-of-order samples with a clear API error. Keep the latest valid sample timestamp.
2. Mark a point `warning` at 70% or above, and `critical` at 90% or above. Any critical reading raises overall `critical` regardless of whether the cause is known.
3. Compare adjacent points: `S1 - S2` suggests a restriction between S1 and S2; `S2 - S3` suggests one between S2 and S3. A difference of at least 25 percentage points sustained for **three consecutive samples** marks `possible_blockage`. Before persistence is met, show `warning` with an explanation.
4. If all three levels rise together and adjacent differences stay below 25 points, report rising water/rain risk rather than a localized blockage. Rainfall input is supporting context; it must not hide a sustained adjacent difference.
5. If no new sample arrives for 60 seconds, mark data `stale` and avoid presenting an old status as live. Show sensor/data failure as an error, not as a blockage.

The suspected location is an **approximate segment**, not a precise position. A high level at one sensor alone does not establish a blockage. Store alerts when severity/segment changes, rather than once per dashboard poll.

## Ownership and conflict prevention

| Owner | Exclusive code paths | Deliverables |
| --- | --- | --- |
| Person 1 — dashboard | `web/**` | UI, typed API client, mock responses for early development, responsive layout, frontend checks, `web/README.md` |
| Person 2 — API | `api/**` | FastAPI endpoints, detection logic, SQLite schema, demo scenarios, backend tests, `api/README.md` |

Both people can read all files. Do not edit the other owner's code paths. The integration owner is **Person 1** for frontend wiring; Person 2 fixes API contract or backend issues in `api/**`. Person 2 owns API response examples. Shared root files are changed by one person at a time after a quick agreement. In `progress.md`, edit only your own section and preserve the other section verbatim; keep the sections separated so ordinary Git merges can combine them. If both people share one machine, use **separate Git worktrees** or separate clones; do not operate two branches in the same working tree at once.

## 24-hour schedule

| Time from start | Person 1 | Person 2 | Exit check |
| --- | --- | --- | --- |
| 0–1 h | Create `web/` scaffold and agree on screen/API fields | Create `api/` scaffold and write example API responses | Contract frozen; both apps start locally |
| 1–8 h | Build dashboard layout, cards, charts/history, mock data states | Implement validation, SQLite storage, status and history endpoints | UI usable with mocks; API accepts and returns readings |
| 8–14 h | Add API client, polling, alerts view, scenario controls | Implement detection, alerts, scenarios, unit tests | Scenario outputs match the rules |
| 14–18 h | Integrate live API; fix UI errors and responsive layout | Support integration, fix API issues, document startup | End-to-end local demo works |
| 18–21 h | Run manual demo checklist and accessibility/basic usability pass | Run backend tests and edge-case checks | No blocking defects; stale/error states work |
| 21–24 h | Prepare demo script and screenshots if useful | Finalize API notes and sample payloads | Fresh checkout can be started; both record handoff in `progress.md` |

When time is tight, prioritize ingestion → detection → current dashboard → demo scenarios. History and polish come next. Do not spend the 24-hour window on hardware or cloud setup.

## Git workflow

1. Keep `main` as the integration branch. Once these planning files are available on `main`, each person creates a branch from the same base: `feature/dashboard` and `feature/api`.
2. Commit small, runnable steps in owned paths. Use descriptive messages such as `Add dashboard sensor cards` or `Implement blockage detection rules`. **Do not put agent names, handles, or agent identifiers in commit subjects or bodies.**
3. Push branches or share them through the agreed remote. Before integration, each person posts their current commit, run commands, tests, and blockers in their own `progress.md` section.
4. Merge `feature/api` into `main` first, then `feature/dashboard`; Person 1 performs the integrated UI check. Resolve contract mismatches in the owning code path. Never force-push `main`.
5. If a merge touches shared files, stop and compare both versions. Preserve both progress sections. Run the smoke test after each merge.

There is no initial commit yet in this repository. The planning files and `.gitignore` must be committed as the base before the two feature branches are created. The person who starts the Git workflow makes that base commit with a project-focused message, such as `Add project planning documents`.

## Verification and definition of done

- From a fresh checkout, documented commands start the API and dashboard without hardware or cloud credentials.
- `normal`, `rain`, both blockage segments, and `critical` scenarios can be triggered from the dashboard and produce understandable status text.
- Three consecutive upstream/downstream differences produce a possible blockage in the correct segment; a single spike does not.
- Rain-like uniform rises do not claim a localized blockage. A critical level still creates a critical alert.
- Invalid input is rejected; missing/stale readings are visibly identified; the dashboard handles API downtime.
- Readings and alert history survive an API restart through SQLite.
- Backend rule tests pass, frontend build passes, and a manual end-to-end run is recorded in `progress.md`.

