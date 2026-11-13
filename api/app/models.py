"""Input validation and public API response shapes."""

from __future__ import annotations

from datetime import datetime
import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator


SensorState = Literal["normal", "warning", "critical"]
Condition = Literal["normal", "warning", "possible_blockage", "critical"]
ScenarioName = Literal["normal", "rain", "blockage_s1_s2", "blockage_s2_s3", "critical"]


class Levels(BaseModel):
    model_config = ConfigDict(extra="forbid")

    S1: float = Field(ge=0, le=100)
    S2: float = Field(ge=0, le=100)
    S3: float = Field(ge=0, le=100)

    @field_validator("S1", "S2", "S3", mode="before")
    @classmethod
    def must_be_finite_number(cls, value: object) -> object:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("Water level must be a number from 0 to 100")
        if not math.isfinite(value):
            raise ValueError("Water level must be finite")
        return value


class ReadingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timestamp: datetime
    levels: Levels
    rain_detected: StrictBool = False

    @field_validator("timestamp", mode="before")
    @classmethod
    def must_be_iso_text(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("Timestamp must be an ISO 8601 string with a timezone")
        return value

    @field_validator("timestamp")
    @classmethod
    def must_have_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Timestamp must include a timezone")
        return value


class ReadingOut(BaseModel):
    timestamp: datetime
    levels: Levels
    rain_detected: bool


class StatusOut(ReadingOut):
    sensor_states: dict[Literal["S1", "S2", "S3"], SensorState]
    overall_state: Condition
    suspected_segment: str | None
    explanation: str
    stale: bool


class AlertOut(BaseModel):
    timestamp: datetime
    severity: Literal["warning", "possible_blockage", "critical"]
    segment: str | None
    explanation: str


class ScenarioIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario: ScenarioName
