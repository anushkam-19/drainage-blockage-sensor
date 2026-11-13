"""Behavior checks for the rules, HTTP contract, and SQLite handoff."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from app.detection import Sample, assess
from app.main import create_app


def sample(levels: tuple[int, int, int], second: int = 0, rain: bool = False) -> Sample:
    return Sample(
        datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=second),
        dict(zip(("S1", "S2", "S3"), levels)),
        rain,
    )


class DetectionTests(unittest.TestCase):
    def test_single_gap_is_warning_then_persistent_blockage(self) -> None:
        readings = [sample((83, 48, 43), second) for second in range(3)]
        self.assertEqual(assess(readings[:1]).overall_state, "warning")
        self.assertEqual(assess(readings[:2]).overall_state, "warning")
        result = assess(readings)
        self.assertEqual(result.overall_state, "possible_blockage")
        self.assertEqual(result.suspected_segment, "S1-S2")

    def test_middle_to_outlet_blockage(self) -> None:
        result = assess([sample((40, 82, 36), second) for second in range(3)])
        self.assertEqual((result.overall_state, result.suspected_segment), ("possible_blockage", "S2-S3"))

    def test_rain_rises_without_localized_blockage(self) -> None:
        result = assess([sample((76, 73, 71), second, True) for second in range(3)])
        self.assertEqual(result.overall_state, "warning")
        self.assertIsNone(result.suspected_segment)

    def test_rain_does_not_hide_sustained_gap(self) -> None:
        result = assess([sample((83, 48, 43), second, True) for second in range(3)])
        self.assertEqual(result.overall_state, "possible_blockage")

    def test_critical_wins_and_keeps_suspected_segment(self) -> None:
        result = assess([sample((42, 94, 34), second) for second in range(3)])
        self.assertEqual(result.overall_state, "critical")
        self.assertEqual(result.suspected_segment, "S2-S3")

    def test_gap_must_be_consecutive(self) -> None:
        readings = [sample((83, 48, 43), 0), sample((30, 29, 28), 1), sample((83, 48, 43), 2)]
        self.assertEqual(assess(readings).overall_state, "warning")


class ApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / "test.db"
        self.client = TestClient(create_app(self.db_path, seed_demo=False))

    def tearDown(self) -> None:
        self.client.close()
        self.temp.cleanup()

    def post(self, levels: dict[str, int], second: int, rain: bool = False):
        timestamp = datetime.now(timezone.utc) + timedelta(seconds=second)
        return self.client.post("/api/readings", json={
            "timestamp": timestamp.isoformat(), "levels": levels, "rain_detected": rain,
        })

    def test_ingestion_contract_and_alert_transition(self) -> None:
        levels = {"S1": 40, "S2": 82, "S3": 36}
        for index in range(3):
            response = self.post(levels, index)
            self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body["overall_state"], "possible_blockage")
        self.assertEqual(body["suspected_segment"], "S2-S3")
        self.assertEqual(body["sensor_states"]["S2"], "warning")
        self.assertFalse(body["stale"])
        self.assertEqual(len(self.client.get("/api/history?limit=2").json()), 2)
        alerts = self.client.get("/api/alerts").json()
        self.assertEqual([item["severity"] for item in alerts], ["possible_blockage", "warning"])
        self.assertEqual(self.post(levels, 3).status_code, 201)
        self.assertEqual(len(self.client.get("/api/alerts").json()), 2)

    def test_invalid_and_out_of_order_readings(self) -> None:
        bad = self.post({"S1": 20, "S2": 120, "S3": 20}, 0)
        self.assertEqual(bad.status_code, 422)
        bad = self.post({"S1": 20, "S2": 20}, 0)
        self.assertEqual(bad.status_code, 422)
        bad = self.post({"S1": 20, "S2": True, "S3": 20}, 0)
        self.assertEqual(bad.status_code, 422)
        bad = self.client.post("/api/readings", json={
            "timestamp": 1760000000,
            "levels": {"S1": 20, "S2": 20, "S3": 20},
        })
        self.assertEqual(bad.status_code, 422)
        bad = self.client.post("/api/readings", json={
            "timestamp": "2026-01-01T00:00:00",
            "levels": {"S1": 20, "S2": 20, "S3": 20},
        })
        self.assertEqual(bad.status_code, 422)
        good = self.post({"S1": 20, "S2": 20, "S3": 20}, 1)
        self.assertEqual(good.status_code, 201)
        self.assertEqual(self.post({"S1": 20, "S2": 20, "S3": 20}, 0).status_code, 409)

    def test_demo_scenarios_and_persistence(self) -> None:
        cases = [
            ("normal", "normal", None),
            ("rain", "warning", None),
            ("blockage_s1_s2", "possible_blockage", "S1-S2"),
            ("blockage_s2_s3", "possible_blockage", "S2-S3"),
            ("critical", "critical", "S2-S3"),
        ]
        for name, condition, segment in cases:
            response = self.client.post("/api/demo/scenario", json={"scenario": name})
            self.assertEqual(response.status_code, 200, name)
            body = response.json()
            self.assertEqual((body["overall_state"], body["suspected_segment"]), (condition, segment), name)
            self.assertEqual(self.client.get("/api/status").json()["overall_state"], condition)
        replacement = TestClient(create_app(self.db_path, seed_demo=False))
        try:
            self.assertEqual(replacement.get("/api/status").json()["overall_state"], "critical")
            self.assertGreaterEqual(len(replacement.get("/api/alerts").json()), 4)
        finally:
            replacement.close()

    def test_old_reading_is_stale(self) -> None:
        old = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
        response = self.client.post("/api/readings", json={
            "timestamp": old,
            "levels": {"S1": 25, "S2": 26, "S3": 27},
        })
        self.assertEqual(response.status_code, 201)
        self.assertTrue(self.client.get("/api/status").json()["stale"])

    def test_dev_cors(self) -> None:
        response = self.client.options("/api/status", headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        })
        self.assertEqual(response.headers.get("access-control-allow-origin"), "http://localhost:5173")


if __name__ == "__main__":
    unittest.main()
