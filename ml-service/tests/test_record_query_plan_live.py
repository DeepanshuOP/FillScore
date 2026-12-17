"""scripts/record_query_plan_live.py: "on a 429 wait once, then stop". The second 429 must stop the run even when both belong to the same
question (the first version counted only the telemetry of questions that had already finished). No network: the sleep is injected."""
from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path

import pytest

_PATH = Path(__file__).resolve().parents[1] / "scripts" / "record_query_plan_live.py"
_spec = importlib.util.spec_from_file_location("record_query_plan_live", _PATH)
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)

OK = {"outcome": "ok"}
R429 = {"outcome": "http_429"}


@pytest.mark.parametrize("finished, current, waits, stops", [
    ([], [R429], True, False),                # the first 429: wait once
    ([], [R429, R429], False, True),          # the second, inside the same question: stop
    ([R429, OK], [R429], False, True),        # the second, in a later question: stop
    ([R429, R429], [], False, True),
    ([OK], [OK], True, False),                # a wait that is not about a 429 (pacing) is taken
])
def test_the_second_429_stops_the_run(finished, current, waits, stops):
    slept, stopped = [], []

    async def real_sleep(seconds: float) -> None:
        slept.append(seconds)

    gate = script.StopAfterSecond429(finished, lambda: stopped.append(True), real_sleep)
    gate.current = current
    asyncio.run(gate.sleep(2.0))
    assert slept == ([2.0] if waits else [])
    assert bool(stopped) is stops and (gate.reason is not None) is stops
