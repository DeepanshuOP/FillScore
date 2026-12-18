"""The committed design v7 tiles and manifest (frontend/app/design-lab/v7/tiles/), checked against facts that do not come from the
builder's own code: the source file's published checksum, the day's print count and volume, hand-computed order figures, budgets.

Source day (data.binance.vision, BTCUSDT 2024-01-03): 2,071,461 aggregate trades (ids 2810358431 to 2812429891, consecutive: the
difference plus one is 2,071,461); buyer-initiated 891,252 and seller-initiated 1,180,209 (their sum is the same 2,071,461);
volume 8,119,455,173 units of 1e-5 BTC = 81,194.55 BTC, of which buyer-initiated 3,910,399,162 and seller-initiated 4,209,056,011
(3,910,399,162 + 4,209,056,011 = 8,119,455,173). Zip SHA-256 d892320f...f74a, equal to Binance's published .CHECKSUM line.

The order (ord-moderate-BTCUSDT-425940): SELL, two fills at 2024-01-03 13:01:46.901 UTC = 1704240000000 + 46906901 ms:
0.00049 BTC at 42553.64 and 0.003751 BTC at 42551.99 (quantities to 6 decimals); quantity 0.004241. The last buyer-initiated print
before the fill is 42557.19 and the last seller-initiated is 42553.64: mid (42557.19 + 42553.64) / 2 = 42555.415.  D = -1.
  fill 1: -(42553.64 - 42555.415) / 42555.415 x 1e4 = 1.775 / 42555.415 x 1e4 = 0.41711 bps
  fill 2: -(42551.99 - 42555.415) / 42555.415 x 1e4 = 3.425 / 42555.415 x 1e4 = 0.80483 bps
  order: (0.00049 x 0.41711 + 0.003751 x 0.80483) / 0.004241 = (0.00020438 + 0.0030189) / 0.004241 = 0.76000 bps
  dollars: 1.775 x 0.00049 + 3.425 x 0.003751 = 0.00086975 + 0.012846875 = 0.013716625
The stored demo measurement of the same order has spread +0.760 bps (order_measurements.json): the same figure.
"""
import hashlib
import json
from pathlib import Path

import pytest

from design_v7.density import decode_density
from design_v7.prints import decode_prints

TILES = Path(__file__).resolve().parents[3] / "frontend" / "app" / "design-lab" / "v7" / "tiles"
T0 = 1704240000000
FILL = T0 + 46906901


@pytest.fixture(scope="module")
def man():
    return json.loads((TILES / "manifest.json").read_text())


def raw(man, name):
    return (TILES / man["tiles"][name]["file"]).read_bytes()


def test_every_file_matches_its_sha256_in_the_manifest(man):
    for name, t in man["tiles"].items():
        data = (TILES / t["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == t["sha256"], name
        assert len(data) == t["bytes"], name


def test_no_unlisted_file_sits_in_the_tiles_folder(man):
    listed = {t["file"] for t in man["tiles"].values()} | {"manifest.json"}
    # `[file]/` is the Next.js route handler that serves these files (code, not data); every other entry must be a listed tile
    assert {p.name for p in TILES.iterdir() if p.name != "[file]"} == listed
    assert (TILES / "[file]").is_dir() and [p.name for p in (TILES / "[file]").iterdir()] == ["route.ts"]


def test_the_budgets_hold(man):
    total = sum(t["bytes"] for t in man["tiles"].values()) + (TILES / "manifest.json").stat().st_size
    assert total <= 1_500_000
    assert man["tiles"]["day24h"]["bytes"] <= 300_000
    assert man["budgets"]["totalBytes"] == sum(t["bytes"] for t in man["tiles"].values())      # the tiles; the manifest cannot state its own size


def test_the_source_is_the_published_file_with_its_checksum(man):
    s = man["source"]
    assert s["url"] == "https://data.binance.vision/data/spot/daily/aggTrades/BTCUSDT/BTCUSDT-aggTrades-2024-01-03.zip"
    assert s["sha256"] == "d892320f4e9b1329ee0274f6656d638ea5306db7d83c4e5a8d1884579a62f74a"
    assert s["checksumLine"].split()[0] == s["sha256"]
    assert s["prints"] == 2071461 and s["lastAggId"] - s["firstAggId"] + 1 == 2071461


def test_the_day_tile_holds_every_print_and_every_unit_of_volume_by_side(man):
    c = decode_density(raw(man, "day24h"))
    assert int(c.buy_n.sum()) == 891252 and int(c.sell_n.sum()) == 1180209
    assert int(c.buy_vol.sum()) == 3910399162 and int(c.sell_vol.sum()) == 4209056011


def test_the_two_hour_tile_holds_exactly_the_prints_of_its_window(man):
    t = man["tiles"]["hour2h"]
    c = decode_density(raw(man, "hour2h"))
    assert t["grid"]["t0Ms"] == T0 + 12 * 3600_000 and t["grid"]["nT"] * t["grid"]["dtMs"] == 2 * 3600_000
    assert int(c.buy_n.sum() + c.sell_n.sum()) == t["prints"] == 622159          # counted from the source in the probe run
    assert int(c.ti.max()) < t["grid"]["nT"] and int(c.pi.max()) < t["grid"]["nP"]


@pytest.mark.parametrize("name,lo,hi", [("prints1min", -30_000, 30_000), ("prints10s", -5_000, 5_000), ("act34", -5_000, 300_000)])
def test_print_tiles_are_sorted_in_their_window_and_have_consecutive_ids(man, name, lo, hi):
    t = man["tiles"][name]
    d = decode_prints(raw(man, name), t["t0Ms"], t["refTicks"])
    assert t["t0Ms"] == FILL + lo and t["t1Ms"] == FILL + hi
    assert len(d.ts_ms) == t["count"] > 0
    assert (d.ts_ms[1:] >= d.ts_ms[:-1]).all()
    assert d.ts_ms.min() >= FILL + lo and d.ts_ms.max() < FILL + hi
    assert t["lastAggId"] - t["firstAggId"] + 1 == t["count"]


def test_the_ten_second_prints_are_a_subset_of_the_one_minute_prints(man):
    a = man["tiles"]["prints10s"]
    b = man["tiles"]["prints1min"]
    assert b["firstAggId"] <= a["firstAggId"] and a["lastAggId"] <= b["lastAggId"]
    da, db = decode_prints(raw(man, "prints10s"), a["t0Ms"], a["refTicks"]), decode_prints(raw(man, "prints1min"), b["t0Ms"], b["refTicks"])
    i = a["firstAggId"] - b["firstAggId"]
    assert da.ts_ms.tolist() == db.ts_ms[i:i + len(da.ts_ms)].tolist()
    assert da.price_ticks.tolist() == db.price_ticks[i:i + len(da.ts_ms)].tolist()


def test_the_order_figures_equal_the_hand_computed_values(man):
    f = man["figures"]
    assert f["tsMs"] == FILL and f["sideLabel"] == "SELL"
    # The hand values use the fill quantities rounded to 6 decimals (0.00049 and 0.003751); the stored quantities carry more digits
    # (the order's is 0.0042408015...), so the tolerances below are the size of that rounding: 2e-7 BTC in quantity, 5e-4 bps, 1e-6 USD.
    assert f["qty"] == pytest.approx(0.004241, abs=2e-7)
    assert f["quote"]["mid"] == pytest.approx(42555.415)
    assert f["quote"]["ask"]["price"] == 42557.19 and f["quote"]["bid"]["price"] == 42553.64      # (42557.19 + 42553.64) / 2 = 42555.415
    assert [x["price"] for x in f["fills"]] == [42553.64, 42551.99]
    assert f["effective"]["bps"] == pytest.approx(0.76000, abs=5e-4)
    assert f["effective"]["usd"] == pytest.approx(0.013716625, abs=1e-6)
    assert f["text"]["effective"] == {"bps": "+0.76", "usd": "+$0.0137", "usd4": "+$0.0137"}
    h = f["text"]["horizons"]["60"]        # the dollars add up in the served text too: +$0.4447 + -$0.4310 = +$0.0137
    assert (h["realizedUsd4"], h["impactUsd4"]) == ("+$0.4447", "\u2212$0.4310")


def test_realized_and_impact_have_opposite_signs_at_every_horizon_and_add_to_the_effective_cost(man):
    f = man["figures"]
    for h in ("1", "15", "60", "300"):
        v = f["horizons"][h]
        assert v["realizedBps"] * v["impactBps"] < 0, h
        assert v["realizedBps"] + v["impactBps"] == pytest.approx(f["effective"]["bps"], abs=1e-9)
        assert v["realizedUsd"] + v["impactUsd"] == pytest.approx(f["effective"]["usd"], abs=1e-9)
    assert f["horizons"]["1"]["impactBps"] == pytest.approx(3.154, abs=5e-4)       # the scan run of the order choice (ORDER.md)
    assert f["horizons"]["300"]["impactBps"] == pytest.approx(-30.96, abs=5e-3)


def test_the_stored_demo_measurement_agrees(man):
    assert man["storedMeasurement"]["spreadBps"] == pytest.approx(0.760, abs=5e-4)
    assert man["figures"]["effective"]["bps"] == pytest.approx(man["storedMeasurement"]["spreadBps"], abs=5e-4)


def test_the_open_source_package_agrees_with_the_manifest(man):
    assert man["checks"]["fillscoreMetrics"] == {"effective": True, "horizons": ["1", "15", "60", "300"], "identity": True}


def test_the_month_values_are_the_products_cost_by_day(man):
    month = json.loads(raw(man, "month"))
    src = json.loads((Path(__file__).resolve().parents[2] / "design_v7" / "inputs" / "month_cost_by_day.json").read_text())
    assert [d["day"] for d in month["days"]] == [d["day"] for d in src["days"]] and len(month["days"]) == 31
    for a, b in zip(month["days"], src["days"]):
        assert a["totalUsd"] == b["totalUsd"] and a["orders"] == b["orders"]
    jan3 = month["days"][2]
    assert jan3["day"] == "2024-01-03" and jan3["orders"] == 13 and jan3["totalUsd"] == pytest.approx(2.6017047164, abs=1e-9)
    assert month["highlight"] == "2024-01-03"
