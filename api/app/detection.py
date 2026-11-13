"""Pure, deterministic prototype detection rules."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Sequence

from .models import Condition, SensorState


SENSOR_IDS = ("S1", "S2", "S3")
WARNING_LEVEL = 70
CRITICAL_LEVEL = 90
DIFFERENCE_LEVEL = 25
PERSISTENCE_SAMPLES = 3


@dataclass(frozen=True)
class Sample:
    timestamp: datetime
    levels: dict[str, float]
    rain_detected: bool = False


@dataclass(frozen=True)
class Assessment:
    sensor_states: dict[str, SensorState]
    overall_state: Condition
    suspected_segment: str | None
    explanation: str


def assess(samples: Sequence[Sample]) -> Assessment:
    """Assess chronological samples, with the newest sample last."""
    if not samples:
        raise ValueError("At least one sample is required")

    current = samples[-1]
    states: dict[str, SensorState] = {}
    for sensor_id in SENSOR_IDS:
        level = current.levels[sensor_id]
        states[sensor_id] = (
            "critical" if level >= CRITICAL_LEVEL else
            "warning" if level >= WARNING_LEVEL else "normal"
        )

    gaps = {
        "S1-S2": current.levels["S1"] - current.levels["S2"],
        "S2-S3": current.levels["S2"] - current.levels["S3"],
    }
    candidates = []
    for segment, gap in gaps.items():
        upstream, downstream = segment.split("-")
        persistent = len(samples) >= PERSISTENCE_SAMPLES and all(
            sample.levels[upstream] - sample.levels[downstream] >= DIFFERENCE_LEVEL
            for sample in samples[-PERSISTENCE_SAMPLES:]
        )
        if persistent:
            candidates.append((gap, segment))
    segment = max(candidates)[1] if candidates else None
    high_gap = max(gaps.values()) >= DIFFERENCE_LEVEL
    critical = any(value >= CRITICAL_LEVEL for value in current.levels.values())
    warning = any(value >= WARNING_LEVEL for value in current.levels.values())

    if critical:
        high_sensor = max(SENSOR_IDS, key=lambda sensor_id: current.levels[sensor_id])
        explanation = f"{high_sensor} is near overflow at {current.levels[high_sensor]:g}%."
        if segment:
            explanation += f" A sustained difference suggests a possible restriction between {segment.replace('-', ' and ')}."
        return Assessment(states, "critical", segment, explanation)

    if segment:
        return Assessment(
            states, "possible_blockage", segment,
            f"A water-level difference persisted for three readings. Inspect the section between {segment.replace('-', ' and ')}.",
        )

    if high_gap:
        return Assessment(
            states, "warning", None,
            "An upstream water-level difference was detected. Waiting for three consecutive readings before marking a possible blockage.",
        )

    if warning:
        explanation = (
            "Water is elevated across the drain with rainfall detected; no localized blockage pattern is present."
            if current.rain_detected else
            "Water level is elevated. No localized blockage pattern is present."
        )
        return Assessment(states, "warning", None, explanation)

    return Assessment(states, "normal", None, "All monitored points are within the normal range. Flow looks steady.")
