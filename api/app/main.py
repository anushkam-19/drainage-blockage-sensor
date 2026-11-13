"""HTTP interface for drainage readings, status, alerts, and demo scenarios."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware

from .models import AlertOut, Levels, ReadingIn, ReadingOut, ScenarioIn, StatusOut
from .storage import OutOfOrderReading, Storage


DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "drain.db"
SCENARIO_LEVELS = {
    "normal": ({"S1": 25, "S2": 28, "S3": 30}, False),
    "rain": ({"S1": 76, "S2": 73, "S3": 71}, True),
    "blockage_s1_s2": ({"S1": 83, "S2": 48, "S3": 43}, False),
    "blockage_s2_s3": ({"S1": 40, "S2": 82, "S3": 36}, False),
    "critical": ({"S1": 42, "S2": 94, "S3": 34}, False),
}


def create_app(db_path: str | Path | None = None, *, seed_demo: bool = True) -> FastAPI:
    storage = Storage(db_path or os.environ.get("DRAIN_DB_PATH", DEFAULT_DB_PATH))
    app = FastAPI(title="Smart Drainage Monitoring API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Accept"],
    )

    if seed_demo and storage.latest() is None:
        now = datetime.now(timezone.utc)
        levels, rain = SCENARIO_LEVELS["normal"]
        for seconds_ago in (10, 5, 0):
            storage.add(ReadingIn(timestamp=(now - timedelta(seconds=seconds_ago)).isoformat(), levels=Levels(**levels), rain_detected=rain))

    @app.get("/api/status", response_model=StatusOut)
    def get_status() -> StatusOut:
        result = storage.latest()
        if result is None:
            raise HTTPException(status_code=404, detail="No readings yet. Post a reading or run a demo scenario.")
        return result

    @app.get("/api/history", response_model=list[ReadingOut])
    def get_history(limit: int = Query(default=50, ge=1, le=200)) -> list[ReadingOut]:
        return storage.history(limit)

    @app.get("/api/alerts", response_model=list[AlertOut])
    def get_alerts(limit: int = Query(default=50, ge=1, le=200)) -> list[AlertOut]:
        return storage.alerts(limit)

    @app.post("/api/readings", response_model=StatusOut, status_code=status.HTTP_201_CREATED)
    def post_reading(reading: ReadingIn) -> StatusOut:
        try:
            return storage.add(reading)
        except OutOfOrderReading as error:
            raise HTTPException(status_code=409, detail=str(error)) from error

    @app.post("/api/demo/scenario", response_model=StatusOut)
    def post_scenario(request: ScenarioIn) -> StatusOut:
        levels, rain = SCENARIO_LEVELS[request.scenario]
        latest = storage.latest()
        now = datetime.now(timezone.utc)
        start = max(now, latest.timestamp + timedelta(milliseconds=1)) if latest else now
        result = None
        for index in range(3):
            result = storage.add(ReadingIn(
                timestamp=(start + timedelta(milliseconds=index)).isoformat(),
                levels=Levels(**levels),
                rain_detected=rain,
            ))
        assert result is not None
        return result

    return app


app = create_app()
