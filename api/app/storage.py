"""SQLite persistence for readings and alert transitions."""

from __future__ import annotations

from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3

from .detection import Assessment, Sample, assess
from .models import AlertOut, Levels, ReadingIn, ReadingOut, StatusOut


class OutOfOrderReading(ValueError):
    """A reading is not newer than the latest accepted reading."""


def utc_text(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds")


def sample_from_row(row: sqlite3.Row) -> Sample:
    return Sample(
        timestamp=datetime.fromisoformat(row["timestamp"]),
        levels={"S1": row["s1"], "S2": row["s2"], "S3": row["s3"]},
        rain_detected=bool(row["rain_detected"]),
    )


def reading_from_row(row: sqlite3.Row) -> ReadingOut:
    sample = sample_from_row(row)
    return ReadingOut(timestamp=sample.timestamp, levels=Levels(**sample.levels), rain_detected=sample.rain_detected)


def status_from_row(row: sqlite3.Row) -> StatusOut:
    sample = sample_from_row(row)
    state = {
        sensor_id: "critical" if level >= 90 else "warning" if level >= 70 else "normal"
        for sensor_id, level in sample.levels.items()
    }
    return StatusOut(
        timestamp=sample.timestamp,
        levels=Levels(**sample.levels),
        rain_detected=sample.rain_detected,
        sensor_states=state,
        overall_state=row["overall_state"],
        suspected_segment=row["suspected_segment"],
        explanation=row["explanation"],
        stale=(datetime.now(timezone.utc) - sample.timestamp).total_seconds() > 60,
    )


class Storage:
    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS readings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL UNIQUE,
                    s1 REAL NOT NULL,
                    s2 REAL NOT NULL,
                    s3 REAL NOT NULL,
                    rain_detected INTEGER NOT NULL,
                    overall_state TEXT NOT NULL,
                    suspected_segment TEXT,
                    explanation TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    segment TEXT,
                    explanation TEXT NOT NULL
                );
            """)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        return connection

    def latest(self) -> StatusOut | None:
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT * FROM readings ORDER BY timestamp DESC LIMIT 1").fetchone()
            return status_from_row(row) if row else None

    def history(self, limit: int) -> list[ReadingOut]:
        with closing(self._connect()) as connection:
            rows = connection.execute("SELECT * FROM readings ORDER BY timestamp DESC LIMIT ?", (limit,)).fetchall()
            return [reading_from_row(row) for row in rows]

    def alerts(self, limit: int) -> list[AlertOut]:
        with closing(self._connect()) as connection:
            rows = connection.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
            return [AlertOut(
                timestamp=datetime.fromisoformat(row["timestamp"]),
                severity=row["severity"],
                segment=row["segment"],
                explanation=row["explanation"],
            ) for row in rows]

    def add(self, reading: ReadingIn) -> StatusOut:
        timestamp = utc_text(reading.timestamp)
        current = Sample(
            timestamp=datetime.fromisoformat(timestamp),
            levels=reading.levels.model_dump(),
            rain_detected=reading.rain_detected,
        )
        with closing(self._connect()) as connection:
            try:
                connection.execute("BEGIN IMMEDIATE")
                latest = connection.execute("SELECT * FROM readings ORDER BY timestamp DESC LIMIT 1").fetchone()
                if latest and timestamp <= latest["timestamp"]:
                    raise OutOfOrderReading("Timestamp must be newer than the latest accepted reading")

                prior_rows = connection.execute("SELECT * FROM readings ORDER BY timestamp DESC LIMIT 2").fetchall()
                samples = [sample_from_row(row) for row in reversed(prior_rows)] + [current]
                result: Assessment = assess(samples)
                connection.execute(
                    """INSERT INTO readings
                       (timestamp, s1, s2, s3, rain_detected, overall_state, suspected_segment, explanation)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (timestamp, current.levels["S1"], current.levels["S2"], current.levels["S3"],
                     int(current.rain_detected), result.overall_state, result.suspected_segment, result.explanation),
                )

                changed = latest is None or (
                    result.overall_state != latest["overall_state"] or
                    result.suspected_segment != latest["suspected_segment"]
                )
                if changed and result.overall_state != "normal":
                    connection.execute(
                        "INSERT INTO alerts (timestamp, severity, segment, explanation) VALUES (?, ?, ?, ?)",
                        (timestamp, result.overall_state, result.suspected_segment, result.explanation),
                    )
                inserted = connection.execute(
                    "SELECT * FROM readings WHERE timestamp = ?", (timestamp,)
                ).fetchone()
                assert inserted is not None
                response = status_from_row(inserted)
                connection.commit()
            except Exception:
                connection.rollback()
                raise

        return response
