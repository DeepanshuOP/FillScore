"""Gate 1 storyboard images: 8 monochrome frames built from the Gate 0 frames (light theme).

Run in the plotting venv (matplotlib + pillow), after `python -m design_v7.gate0`:
    cd ml-service && ../.work/design-v7/venv/bin/python -m design_v7.storyboard

No figure is computed here. Frames 1 to 6 are Gate 0 renders turned to greyscale (frame 6 is the Gate 0 bracket drawing for the +5 min
horizon, drawn by gate0.frame_bracket from the manifest). Frame 7 (the reverse zoom) and frame 8 (the handoff) are composites of the
Gate 0 day and month frames: the day frame shrinks into the January 3 bar, and the permanent "Open the app" link is boxed.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from design_v7 import gate0

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / ".work" / "design-v7" / "gate0" / "light"
EXTRA = ROOT / ".work" / "design-v7" / "storyboard-src"
OUT = ROOT / "frontend" / "app" / "design-lab" / "v7" / "storyboard" / "images"

PLOT = gate0.PLOT            # (x0, y0, x1, y1) of the plot box in a 1600x1000 frame
LINK_BOX = (1360, 905, 1528, 948)   # "Open the app" at the right end of the ruler (Gate 0 chrome)


def grey(p: Path) -> Image.Image:
    return Image.open(p).convert("L")


def accent_bar_box(month_rgb: Image.Image) -> tuple[int, int, int, int]:
    """Bounding box of the accent-coloured bar (January 3) inside the plot area of the light month frame."""
    a = np.asarray(month_rgb.convert("RGB")).astype(int)
    r, g, b = (int(gate0.THEMES["light"]["accent"][i:i + 2], 16) for i in (1, 3, 5))
    d = np.abs(a - np.array([r, g, b])).sum(axis=2)
    ys, xs = np.nonzero(d < 24)
    keep = (xs > PLOT[0]) & (xs < PLOT[2]) & (ys > PLOT[1]) & (ys < PLOT[3] + 2)
    xs, ys = xs[keep], ys[keep]
    # the bar is the only tall run of accent pixels; the callout's leader line and text are thin
    cols = np.unique(xs)
    tall = [c for c in cols if (xs == c).sum() >= 150]
    sel = np.isin(xs, tall)
    xs, ys = xs[sel], ys[sel]
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def reverse_zoom(day: Image.Image, month_rgb: Image.Image) -> Image.Image:
    """Mid-zoom: the month, dimmed, and the day's plot area shrinking toward its own bar (January 3)."""
    month = month_rgb.convert("L")
    x0, y0, x1, y1 = accent_bar_box(month_rgb)
    out = Image.blend(month, Image.new("L", month.size, 238), 0.55)       # the month, dimmed
    w, h = 520, 210                                                       # the day's plot area, partway through the zoom
    cx = (x0 + x1) // 2
    bx0, by0 = min(max(cx - w // 2, PLOT[0]), PLOT[2] - w), y1 - h - 120
    small = day.crop(PLOT).resize((w, h), Image.LANCZOS)
    out.paste(small, (bx0, by0))
    d = ImageDraw.Draw(out)
    d.rectangle((bx0 - 1, by0 - 1, bx0 + w, by0 + h), outline=20, width=2)
    d.rectangle((x0, y0, x1, y1), outline=20, width=2)                    # the bar the day is heading for
    d.line((bx0, by0 + h, x0, y0), fill=20, width=1)                      # the path the box follows
    d.line((bx0 + w, by0 + h, x1, y0), fill=20, width=1)
    return out


def handoff(month: Image.Image) -> Image.Image:
    out = month.copy()
    d = ImageDraw.Draw(out)
    x0, y0, x1, y1 = LINK_BOX
    d.rectangle((x0, y0, x1, y1), outline=20, width=3)
    return out


def main() -> list[Path]:
    man = json.loads((gate0.TILES / "manifest.json").read_text())
    EXTRA.mkdir(parents=True, exist_ok=True)
    F = gate0.Frame(man, "light")
    five = gate0.frame_bracket(F, EXTRA, hz="300", name="07-bracket-300s.png")
    day, month_rgb = grey(SRC / "01-day-24h.png"), Image.open(SRC / "06-month-bar.png")
    frames = {
        "sb-1-day.png": day,
        "sb-2-hour.png": grey(SRC / "02-hour-1h.png"),
        "sb-3-minute.png": grey(SRC / "03-minute-1m.png"),
        "sb-4-second.png": grey(SRC / "04-second-1s.png"),
        "sb-5-split-1min.png": grey(SRC / "05-bracket-60s.png"),
        "sb-6-split-5min.png": grey(five),
        "sb-7-reverse-zoom.png": reverse_zoom(day, month_rgb),
        "sb-8-handoff.png": handoff(month_rgb.convert("L")),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()
    paths = []
    for name, im in frames.items():
        assert im.mode == "L" and im.size == (1600, 1000), (name, im.mode, im.size)
        p = OUT / name
        im.save(p, optimize=True)
        paths.append(p)
    return paths


if __name__ == "__main__":
    for p in main():
        print(p, p.stat().st_size)
