"""Gate 0: static real-data frames of design v7, drawn from the committed tiles and manifest (not a sketch).

Needs matplotlib, which the service does not depend on, so it runs in its own venv (never in the service venv):
    uv venv .work/design-v7/venv --python 3.11 && uv pip install --python .work/design-v7/venv matplotlib fonttools brotli
    cd ml-service && ../.work/design-v7/venv/bin/python -m design_v7.gate0
Fonts: Geist and Departure Mono, both already in production (OFL), converted from the repo's woff2 files to ttf in .work/design-v7/fonts.

What is plotted is what the tiles and the manifest serve. The script computes layout only: axis ranges (from the manifest's views),
tick positions, and the log intensity of the heat field. Every printed figure is a string from the manifest's `text` blocks.
Light: paper ground, two muted hues for the two aggressor sides, one vermillion accent that only the fill uses.
Dark: matte ink ground, the same roles, no glow, no blur.
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

import numpy as np
import matplotlib

matplotlib.use("Agg")
from matplotlib import font_manager, pyplot as plt  # noqa: E402
from matplotlib.ticker import FuncFormatter, MaxNLocator  # noqa: E402

from .density import decode_density  # noqa: E402
from .prints import decode_prints  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TILES = ROOT / "frontend/app/design-lab/v7/tiles"
FONTS = ROOT / ".work/design-v7/fonts"
OUT = ROOT / ".work/design-v7/gate0"
W, H = 1600, 1000
PLOT = (120, 235, 1520, 800)                       # left, top, right, bottom in pixels
MINUS = "\u2212"

THEMES = {
    "light": dict(ground="#F2EEE4", ink="#1C1B18", mute="#5E594D", rule="#CFC8B8", buy="#4A7488", sell="#A9783B", accent="#D2391B"),
    "dark": dict(ground="#131211", ink="#E9E4D7", mute="#9A9484", rule="#34312C", buy="#7CA8BC", sell="#D1A56A", accent="#FF5A2E"),
}


def rgb(h: str) -> np.ndarray:
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def contrast(a: str, b: str) -> float:
    def lum(h):
        c = rgb(h)
        c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def clock(ms: float, frac: int = 0) -> str:
    t = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)
    s = t.strftime("%H:%M:%S")
    return s + (f".{t.microsecond // 1000:03d}" if frac else "")


class Frame:
    def __init__(self, man: dict, theme: str):
        self.man, self.t = man, THEMES[theme]
        self.name = theme
        for f in ("Geist.ttf", "DepartureMono.ttf"):
            font_manager.fontManager.addfont(str(FONTS / f))
        self.sans = font_manager.FontProperties(fname=str(FONTS / "Geist.ttf")).get_name()
        self.mono = font_manager.FontProperties(fname=str(FONTS / "DepartureMono.ttf")).get_name()

    # ---- canvas -----------------------------------------------------------------------------------------------
    def new(self):
        fig = plt.figure(figsize=(W / 100, H / 100), dpi=100, facecolor=self.t["ground"])
        return fig

    def text(self, fig, x, y, s, size=12, color=None, mono=False, ha="left", va="baseline", weight="normal", alpha=1.0):
        return fig.text(x / W, 1 - y / H, s, fontsize=size, color=color or self.t["ink"], family=self.mono if mono else self.sans, ha=ha, va=va,
                        fontweight=weight, alpha=alpha)

    def axes(self, fig):
        l, tp, r, b = PLOT
        ax = fig.add_axes([l / W, 1 - b / H, (r - l) / W, (b - tp) / H], facecolor=self.t["ground"])
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color(self.t["rule"])
        ax.tick_params(colors=self.t["mute"], labelsize=10.5, length=4, width=0.8, color=self.t["rule"])
        for lab in ax.get_xticklabels() + ax.get_yticklabels():
            lab.set_family(self.mono)
        return ax

    def style_ticks(self, ax):
        for lab in ax.get_xticklabels() + ax.get_yticklabels():
            lab.set_family(self.mono)
            lab.set_color(self.t["mute"])

    def chrome(self, fig, active: str, title: str | None, caption: str | None, cue: bool = False):
        t, man = self.t, self.man
        if title:
            self.text(fig, 120, 62, title, 12.5, t["mute"], mono=True)
        if caption:
            self.text(fig, 120, 112, caption, 21, t["ink"])
        self.text(fig, 120, 872, man["provenance"], 12.5, t["mute"], mono=True)
        # ruler: the timecodes are navigation; the permanent link sits at the right end
        items = [("24h", "24h"), ("1h", "1h"), ("1m", "1m"), ("10s", "10s"), ("1s", "1s"), ("5m", "+5m"), ("month", "month")]
        x0, x1 = 120, 1230
        step = (x1 - x0) / (len(items) - 1)
        y = 925
        fig.add_artist(plt.Line2D([x0 / W, x1 / W], [1 - (y - 22) / H] * 2, color=t["rule"], lw=1.0, transform=fig.transFigure))
        for i, (key, label) in enumerate(items):
            x = x0 + i * step
            on = key == active
            fig.add_artist(plt.Line2D([x / W] * 2, [1 - (y - 22) / H, 1 - (y - (32 if on else 28)) / H], color=t["accent"] if on else t["mute"], lw=2.2 if on else 1.0,
                                      transform=fig.transFigure))
            self.text(fig, x, y + 8, label, 13, t["ink"] if on else t["mute"], mono=True, ha="center", weight="bold" if on else "normal")
        self.text(fig, 1520, y + 8, "Open the app \u2192", 15, t["ink"], ha="right", weight="bold")
        fig.add_artist(plt.Line2D([1388 / W, 1520 / W], [1 - (y + 16) / H] * 2, color=t["ink"], lw=1.2, transform=fig.transFigure))
        if cue:
            self.text(fig, 800, 978, "Scroll to zoom from one day to one fill", 13.5, t["mute"], ha="center")

    def fill_marker(self, ax, x, y, big=1.0, label=None, dx=0, dy=0, ha="left"):
        t = self.t
        ax.scatter([x], [y], s=210 * big, facecolors="none", edgecolors=t["accent"], linewidths=1.6, zorder=20)
        ax.scatter([x], [y], s=62 * big, facecolors=t["accent"], edgecolors=t["ground"], linewidths=1.4, zorder=21)
        if label:
            ax.annotate(label, (x, y), xytext=(dx, dy), textcoords="offset points", color=t["ink"], fontsize=12.5, family=self.sans, ha=ha, va="center",
                        arrowprops=dict(arrowstyle="-", color=t["accent"], lw=1.2, shrinkA=0, shrinkB=9), zorder=22)

    # ---- helpers ----------------------------------------------------------------------------------------------
    def view(self, level_id):
        return next(l for l in self.man["levels"] if l["id"] == level_id)["view"]

    def decode_density_dense(self, name):
        t = self.man["tiles"][name]
        c = decode_density((TILES / t["file"]).read_bytes())
        g = t["grid"]
        buy = np.zeros((g["nP"], g["nT"]))
        sell = np.zeros((g["nP"], g["nT"]))
        buy[c.pi, c.ti] = c.buy_vol
        sell[c.pi, c.ti] = c.sell_vol
        ext = (g["t0Ms"], g["t0Ms"] + g["nT"] * g["dtMs"], g["p0Ticks"] / 100, (g["p0Ticks"] + g["nP"] * g["dpTicks"]) / 100)
        return buy, sell, ext

    def heat(self, ax, name, view):
        t = self.t
        buy, sell, ext = self.decode_density_dense(name)
        vol = buy + sell
        ref = np.percentile(vol[vol > 0], 99.0)
        s = np.clip(np.log1p(vol) / np.log1p(ref), 0, 1)
        share = buy / np.maximum(vol, 1)
        # neutral where the two sides traded equally, tinted toward the side that led the volume in the cell
        lead = np.clip(np.abs(share - 0.5) * 2.0, 0, 1)[..., None] ** 0.8
        hue = np.where((share >= 0.5)[..., None], rgb(t["buy"])[None, None, :], rgb(t["sell"])[None, None, :])
        col = rgb(t["mute"])[None, None, :] * (1 - lead) + hue * lead
        a = np.where(vol > 0, 0.16 + 0.84 * s, 0.0)[..., None]
        img = rgb(t["ground"])[None, None, :] * (1 - a) + col * a
        ax.imshow(img, origin="lower", extent=ext, aspect="auto", interpolation="nearest", zorder=1)
        self.setview(ax, view)

    def setview(self, ax, view):
        ax.set_xlim(view["t0Ms"], view["t1Ms"])
        ax.set_ylim(view["pLoTicks"] / 100, view["pHiTicks"] / 100)
        span = (view["pHiTicks"] - view["pLoTicks"]) / 100
        dp = 0 if span > 60 else 1 if span > 6 else 2
        ax.yaxis.set_major_locator(MaxNLocator(6))
        ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:,.{dp}f}"))
        self.time_axis(ax, view["t0Ms"], view["t1Ms"])
        ax.set_ylabel("price, USDT", color=self.t["mute"], fontsize=11, family=self.mono, labelpad=10)
        self.style_ticks(ax)

    def time_axis(self, ax, t0, t1, target=7):
        span = t1 - t0
        steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000, 900000, 1800000, 3600000, 7200000, 10800000, 14400000]
        step = next(s for s in steps if span / s <= target)
        first = (int(t0) // step + 1) * step if int(t0) % step else int(t0)
        ticks = list(range(first, int(t1) + 1, step))
        frac = 3 if step < 1000 else 0
        ax.set_xticks(ticks)
        ax.set_xticklabels([("24:00" if x % 86_400_000 == 0 and x > t0 else clock(x, frac)[:5]) if step >= 60000 else clock(x, frac) for x in ticks])

    def prints(self, name):
        t = self.man["tiles"][name]
        return decode_prints((TILES / t["file"]).read_bytes(), t["t0Ms"], t["refTicks"])

    def scatter_prints(self, ax, d, view, k=1.0):
        t = self.t
        m = (d.ts_ms >= view["t0Ms"]) & (d.ts_ms < view["t1Ms"])
        size = (3.0 + 1.6 * d.bucket) * k
        for buyer, c in ((False, t["sell"]), (True, t["buy"])):
            sel = m & (d.buyer_initiated == buyer)
            ax.scatter(d.ts_ms[sel], d.price_ticks[sel] / 100, s=size[sel], color=c, alpha=0.82, linewidths=0, zorder=5)

    def legend_density(self, fig, y=210):
        t = self.t
        x = 120
        for c, s in ((t["buy"], "buyer-initiated volume led the cell"), (t["sell"], "seller-initiated volume led the cell"), (t["mute"], "about equal")):
            fig.add_artist(plt.Rectangle(((x) / W, 1 - (y + 1) / H), 0.0095, 0.0125, color=c, transform=fig.transFigure))
            self.text(fig, x + 20, y, s, 12.5, t["mute"])
            x += 20 + 8.0 * len(s) + 26
        self.text(fig, x, y, ("brighter" if self.name == "dark" else "darker") + " = more volume (log scale)", 12.5, t["mute"])

    def legend(self, fig, y=210):
        t = self.t
        x = 120
        for c, s in ((t["buy"], "buyer-initiated print"), (t["sell"], "seller-initiated print")):
            fig.add_artist(plt.Circle(((x + 6) / W, 1 - (y - 5) / H), 0.0038, color=c, transform=fig.transFigure))
            self.text(fig, x + 20, y, s, 12.5, t["mute"])
            x += 235
        self.text(fig, x + 10, y, "dot area follows the size bucket of the print", 12.5, t["mute"])

    def save(self, fig, folder: Path, name: str):
        folder.mkdir(parents=True, exist_ok=True)
        p = folder / name
        fig.savefig(p, dpi=100, facecolor=self.t["ground"])
        plt.close(fig)
        return p


# ---- the six frames -----------------------------------------------------------------------------------------------
def frame_day(F: Frame, folder):
    man, t = F.man, F.t
    fig = F.new()
    fig.text(120 / W, 1 - 72 / H, "Your exchange shows the fee.", fontsize=33, color=t["ink"], family=F.sans, fontweight="bold", va="baseline")
    fig.text(120 / W, 1 - 128 / H, "This shows what the fill cost.", fontsize=33, color=t["accent"], family=F.sans, fontweight="bold", va="baseline")
    F.text(fig, 120, 168, f"BTCUSDT on Binance spot, 2024-01-03 UTC: {man['source']['prints']:,} public prints. One of them is the fill.", 13.5, t["mute"], mono=True)
    ax = F.axes(fig)
    v = F.view("24h")
    F.heat(ax, "day24h", v)
    f = man["figures"]
    F.fill_marker(ax, f["tsMs"], f["avgPrice"], 1.0, f"your fill, {f['text']['fillTime']} UTC", dx=70, dy=-96, ha="left")
    F.chrome(fig, "24h", None, None, cue=True)
    F.legend_density(fig, 207)
    return F.save(fig, folder, "01-day-24h.png")


def frame_hour(F: Frame, folder):
    man, t = F.man, F.t
    v = F.view("1h")
    fig = F.new()
    F.chrome(fig, "1h", "1 h  " + v["windowText"], "The hour around the fill: where the prints were, side by side.")
    ax = F.axes(fig)
    F.heat(ax, "hour2h", v)
    f = man["figures"]
    F.fill_marker(ax, f["tsMs"], f["avgPrice"], 1.0, "your fill", dx=-70, dy=-44, ha="right")
    F.legend_density(fig, 207)
    return F.save(fig, folder, "02-hour-1h.png")


def frame_minute(F: Frame, folder):
    man, t = F.man, F.t
    v = F.view("1m")
    fig = F.new()
    F.chrome(fig, "1m", "1 min  " + v["windowText"], "One minute: every print at its own time and its own price.")
    ax = F.axes(fig)
    F.setview(ax, v)
    F.scatter_prints(ax, F.prints("prints1min"), v)
    f = man["figures"]
    F.fill_marker(ax, f["tsMs"], f["avgPrice"], 1.0, "your fill", dx=-60, dy=-46, ha="right")
    F.legend(fig, 207)
    return F.save(fig, folder, "03-minute-1m.png")


def frame_second(F: Frame, folder):
    man, t = F.man, F.t
    v = F.view("1s")
    f = man["figures"]
    q, tx = f["quote"], f["text"]
    fig = F.new()
    F.chrome(fig, "1s", "1 s  " + v["windowText"], "The second before the fill: two prints, their mid, the fill, and the distance between.")
    ax = F.axes(fig)
    F.setview(ax, v)
    d = F.prints("prints10s")
    F.scatter_prints(ax, d, v, k=2.2)
    # the last buyer-initiated and last seller-initiated print before the fill (ids found by the manifest's own time and price)
    for side, c in (("ask", t["buy"]), ("bid", t["sell"])):
        x, y = q[side]["tsMs"], q[side]["price"]
        ax.scatter([x], [y], s=150, facecolors="none", edgecolors=t["ink"], linewidths=1.5, zorder=12)
    ax.annotate(f"last buyer-initiated print  {tx['ask']}  {tx['askTime']}", (q["ask"]["tsMs"], q["ask"]["price"]), xytext=(-26, 18), textcoords="offset points", ha="right", va="center",
                color=t["ink"], fontsize=11.5, family=F.mono, arrowprops=dict(arrowstyle="-", color=t["ink"], lw=0.9, shrinkB=8))
    ax.annotate(f"last seller-initiated print  {tx['bid']}  {tx['bidTime']}", (q["bid"]["tsMs"], q["bid"]["price"]), xytext=(-26, 6), textcoords="offset points", ha="right", va="center",
                color=t["ink"], fontsize=11.5, family=F.mono, arrowprops=dict(arrowstyle="-", color=t["ink"], lw=0.9, shrinkB=8))
    ax.axhline(q["mid"], color=t["ink"], lw=1.0, ls=(0, (5, 4)), zorder=6, xmin=0.02, xmax=0.985)
    ax.text(v["t1Ms"] - 6, q["mid"] + 0.22, f"mid  {tx['mid']}", color=t["ink"], fontsize=11.5, family=F.mono, ha="right", va="bottom", zorder=7)
    F.fill_marker(ax, f["tsMs"], f["avgPrice"], 1.1)
    ax.annotate(f"fill  {tx['avgPrice']}  {tx['fillTime']}  ({len(f['fills'])} fills, average)", (f["tsMs"], f["avgPrice"]), xytext=(-36, -52), textcoords="offset points",
                ha="right", va="center", color=t["ink"], fontsize=11.5, family=F.mono, zorder=22, arrowprops=dict(arrowstyle="-", color=t["accent"], lw=1.2, shrinkA=0, shrinkB=10))
    # the caliper from the mid to the fill, to the right of the fill
    cx = f["tsMs"] + (v["t1Ms"] - v["t0Ms"]) * 0.035
    ax.annotate("", xy=(cx, f["avgPrice"]), xytext=(cx, q["mid"]), arrowprops=dict(arrowstyle="|-|,widthA=0.55,widthB=0.55", color=t["accent"], lw=1.8, shrinkA=0, shrinkB=0), zorder=15)
    ax.text(cx + (v["t1Ms"] - v["t0Ms"]) * 0.012, (f["avgPrice"] + q["mid"]) / 2, f"{tx['effective']['bps']} bps\n{tx['effective']['usd4']}", color=t["accent"], fontsize=17, family=F.mono,
            ha="left", va="center", zorder=16, fontweight="bold")
    F.legend(fig, 207)
    return F.save(fig, folder, "04-second-1s.png")


HEADLINES = {
    "60": "One minute later the market had moved. The total cost stayed the same; its two parts did not.",
    "300": "Five minutes later the two parts were larger still. The total cost stayed the same.",
}


def frame_bracket(F: Frame, folder, hz: str = "60", name: str = "05-bracket-60s.png"):
    man, t = F.man, F.t
    f = man["figures"]
    h = f["horizons"][hz]
    tx, th = f["text"], f["text"]["horizons"][hz]
    fig = F.new()
    F.chrome(fig, "5m", ("+5 min  " if hz == "300" else f"+{hz} s  ") + th["at"] + " UTC", HEADLINES[hz])
    ax = fig.add_axes([PLOT[0] / W, 1 - PLOT[3] / H, (PLOT[2] - PLOT[0]) / W, (PLOT[3] - PLOT[1]) / H], facecolor=t["ground"])
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.spines["bottom"].set_color(t["rule"])
    ax.set_yticks([])
    lo, hi = -36.0, 12.0
    ax.set_xlim(lo, hi)
    ax.set_ylim(-4.7, 3.4)
    ticks = list(range(-35, 11, 5))
    ax.set_xticks(ticks)
    ax.set_xticklabels([("0" if x == 0 else (f"+{x}" if x > 0 else f"{MINUS}{abs(x)}")) for x in ticks])
    ax.tick_params(colors=t["mute"], labelsize=10.5, length=4, width=0.8, color=t["rule"])
    F.style_ticks(ax)
    ax.text(lo + 0.3, 3.25, "bps of the mid at the fill; positive is a cost to the seller", color=t["mute"], fontsize=11, family=F.mono, ha="left", va="top")
    eff, imp, rea = f["effective"]["bps"], h["impactBps"], h["realizedBps"]
    ax.axvline(0, color=t["rule"], lw=1.0, zorder=1)
    ax.axhline(0, color=t["rule"], lw=1.0, zorder=1)
    ax.scatter([0], [0], marker="|", s=420, color=t["ink"], linewidths=1.6, zorder=9)
    # the later mids of the four horizons sit where their price impact puts them on this axis
    for k, hz in f["horizons"].items():
        on = k == hz
        ax.scatter([hz["impactBps"]], [0], s=70 if on else 34, facecolors=t["ink"] if on else t["ground"], edgecolors=t["ink"], linewidths=1.3, zorder=8)
        ax.text(hz["impactBps"], 0.5, f"+{k} s" if k != "300" else "+5 min", ha="center", va="bottom", fontsize=11.5, family=F.mono, color=t["ink"] if on else t["mute"])
    ax.text(0, -0.42, "mid at the fill", ha="center", va="top", fontsize=11.5, family=F.sans, color=t["mute"])
    # the caliper: mid to fill, the effective cost, fixed length
    ax.annotate("", xy=(eff, 2.15), xytext=(0, 2.15), arrowprops=dict(arrowstyle="|-|,widthA=0.7,widthB=0.7", color=t["accent"], lw=2.2, shrinkA=0, shrinkB=0), zorder=10)
    ax.scatter([eff], [0], s=95, facecolors=t["accent"], edgecolors=t["ground"], linewidths=1.4, zorder=12)
    ax.text(-0.8, 2.15, f"effective cost  {tx['effective']['bps']} bps  {tx['effective']['usd4']}", ha="right", va="center", fontsize=14, family=F.mono, color=t["accent"], fontweight="bold")
    # the split: mid to later mid (impact), later mid to fill (realized spread)
    ax.annotate("", xy=(imp, -1.55), xytext=(0, -1.55), arrowprops=dict(arrowstyle="-|>", color=t["buy"], lw=2.4, shrinkA=0, shrinkB=0, mutation_scale=16), zorder=9)
    ax.text(imp / 2, -1.2, f"price impact  {th['impactBps']} bps  {th['impactUsd4']}", ha="center", va="bottom", fontsize=13, family=F.mono, color=t["ink"])
    ax.text(imp / 2, -1.9, "mid to the later mid", ha="center", va="top", fontsize=11.5, family=F.sans, color=t["mute"])
    ax.annotate("", xy=(eff, -3.05), xytext=(imp, -3.05), arrowprops=dict(arrowstyle="-|>", color=t["sell"], lw=2.4, shrinkA=0, shrinkB=0, mutation_scale=16), zorder=9)
    ax.text((imp + eff) / 2, -2.7, f"realized spread  {th['realizedBps']} bps  {th['realizedUsd4']}", ha="center", va="bottom", fontsize=13, family=F.mono, color=t["ink"])
    ax.text((imp + eff) / 2, -3.4, "later mid to the fill", ha="center", va="top", fontsize=11.5, family=F.sans, color=t["mute"])
    ax.plot([imp, imp], [-3.05, 0], color=t["rule"], lw=0.9, ls=(0, (2, 3)), zorder=2)
    fig.text(1520 / W, 1 - 178 / H, f"effective {tx['effective']['bps']} = realized {th['realizedBps']} + impact {th['impactBps']}  bps", fontsize=15, color=t["ink"], family=F.mono, ha="right",
             fontweight="bold")
    fig.text(1520 / W, 1 - 206 / H, f"{tx['effective']['usd4']} = {th['realizedUsd4']} + {th['impactUsd4']}", fontsize=13, color=t["mute"], family=F.mono, ha="right")
    return F.save(fig, folder, name)


def frame_month(F: Frame, folder):
    man, t = F.man, F.t
    month = json.loads((TILES / man["tiles"]["month"]["file"]).read_text())
    days = month["days"]
    fig = F.new()
    F.chrome(fig, "month", "month  January 2024, UTC days", "The same day, one bar of the account's cost by day.")
    ax = F.axes(fig)
    xs = np.arange(len(days))
    ys = [d["totalUsd"] for d in days]
    cols = [t["accent"] if d["day"] == month["highlight"] else t["mute"] for d in days]
    ax.bar(xs, ys, width=0.72, color=cols, alpha=1.0, zorder=3)
    for i, d in enumerate(days):
        if d["day"] != month["highlight"]:
            ax.patches[i].set_alpha(0.55)
    ax.axhline(0, color=t["rule"], lw=1.0, zorder=2)
    ax.set_xlim(-0.8, len(days) - 0.2)
    ax.set_ylim(0, max(ys) * 1.22)
    ax.set_xticks(xs)
    ax.set_xticklabels([str(int(d["day"][-2:])) for d in days])
    ax.yaxis.set_major_locator(MaxNLocator(5))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"${v:,.2f}"))
    ax.set_ylabel("total cost per day, USD", color=t["mute"], fontsize=11, family=F.mono, labelpad=10)
    F.style_ticks(ax)
    i = next(i for i, d in enumerate(days) if d["day"] == month["highlight"])
    d = days[i]
    ax.annotate(f"{d['day']}   {d['totalText']}   {d['orders']} orders", (i, d["totalUsd"]), xytext=(-4, 250), textcoords="offset points", ha="left", va="center", color=t["ink"],
                fontsize=14, family=F.mono, arrowprops=dict(arrowstyle="-", color=t["accent"], lw=1.3, shrinkB=2))
    F.text(fig, 120, 207, "Account demo-moderate, all symbols, orders placed on each UTC day. Fees, execution and unfilled orders are in the total.", 12.5, t["mute"])
    return F.save(fig, folder, "06-month-bar.png")


def main(out: Path = OUT) -> list[Path]:
    man = json.loads((TILES / "manifest.json").read_text())
    paths, lines = [], []
    for theme in ("light", "dark"):
        F = Frame(man, theme)
        folder = out / theme
        for fn in (frame_day, frame_hour, frame_minute, frame_second, frame_bracket, frame_month):
            paths.append(fn(F, folder))
        t = THEMES[theme]
        lines.append(f"- {theme}: ground {t['ground']}; ink {contrast(t['ink'], t['ground']):.1f}:1, muted text {contrast(t['mute'], t['ground']):.1f}:1, buyer hue {contrast(t['buy'], t['ground']):.1f}:1, "
                     f"seller hue {contrast(t['sell'], t['ground']):.1f}:1, accent {contrast(t['accent'], t['ground']):.1f}:1")
    (out / "README.md").write_text("# Gate 0 frames (real data, from the committed tiles)\n\n" + "\n".join(f"- `{p.relative_to(ROOT)}`" for p in paths) + "\n\nWCAG contrast against the ground:\n\n" + "\n".join(lines) + "\n")
    return paths


if __name__ == "__main__":
    for p in main():
        print(p)
