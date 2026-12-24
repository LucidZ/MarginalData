#!/usr/bin/env python3
"""
Generate FlagColors data (step 2; step 1 is scripts/render-flag-colors.mjs).

Every national flag (193 UN members + Vatican City + Palestine), stretched to
3:2 at 240x160, has each pixel matched to the nearest of seven color families
in CIELAB. The page does all the stacking (heatmaps, distinctive-color map,
accent collage) itself from two image atlases, so this script only writes:

  public/data/flag-colors/atlas.png    all 195 flags, 15 per row, 240x160 each (RGBA)
  public/data/flag-colors/classes.png  same layout, grayscale: family index x32 (0-6 colors, 7 = transparent)
  public/data/flag-colors/flags.json   one record per flag: share, centroid and mean RGB of
                                       each family; exact palette (from a 1500px render,
                                       snapped to the colors the SVG declares; see palette())
  public/data/flag-colors/full/<code>.webp  720px display image for the palette section
  public/data/flag-colors/history.json      San Marino through time: scripts/flag_colors_history.json
                                            plus aspect and exact palette per drawing
  public/data/flag-colors/history/<id>.webp display image per drawing

Requires: pillow, numpy.
    python scripts/generate_flag_colors_data.py [--history]   (--history: only the history files)
"""

import json
import os
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).parent.parent
os.chdir(root)
RAW = Path("data/raw/flag-colors")
OUT = Path("public/data/flag-colors")
(OUT / "full").mkdir(parents=True, exist_ok=True)

W, H, COLS = 240, 160, 15
FAMILIES = ["red", "orange", "yellow", "green", "blue", "white", "black"]
# Several prototypes per family so that maroon (Qatar, Latvia), sky blue
# (Argentina, Botswana) and gold all land where a person would put them.
PROTOS = {
    "red": [(206, 17, 38), (237, 41, 57), (180, 0, 0), (138, 21, 56), (220, 36, 31)],
    "orange": [(255, 153, 51), (247, 127, 0), (255, 130, 0)],
    "yellow": [(252, 209, 22), (255, 206, 0), (253, 185, 19), (255, 230, 0)],
    "green": [(0, 122, 61), (0, 154, 68), (0, 106, 78), (0, 135, 81), (20, 90, 50)],
    "blue": [(0, 40, 104), (0, 56, 147), (0, 82, 147), (0, 35, 149), (117, 170, 219), (65, 143, 222), (0, 114, 198)],
    "white": [(255, 255, 255), (240, 240, 240)],
    "black": [(0, 0, 0), (40, 40, 40)],
}
MERGE_DE = 4.0  # palette shades closer than this (CIELAB distance) count as one color
MIN_SHARE = 0.00005  # palette colors smaller than 0.005% of the flag are dropped as render noise
PRESENT = 0.00001  # a declared color counts only if this share of pixels renders it exactly (hidden fills don't)
SOLID = 0.0002  # an undeclared color counts if this share of pixels sits inside a solid patch of it
# (opacity overlays and gradients make real colors the file never names; edge blends are never solid)
NAMED = {"red": "#ff0000", "green": "#008000", "gold": "#ffd700", "purple": "#800080", "olive": "#808000",
         "black": "#000000", "white": "#ffffff", "blue": "#0000ff", "yellow": "#ffff00"}


def to_lab(rgb):
    c = np.asarray(rgb, float) / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


proto_rgb, proto_fam = [], []
for i, fam in enumerate(FAMILIES):
    for p in PROTOS[fam]:
        proto_rgb.append(p)
        proto_fam.append(i)
proto_lab = to_lab(proto_rgb)
proto_fam = np.array(proto_fam)


def classify(rgba):
    lab = to_lab(rgba[..., :3]).reshape(-1, 3)
    d = ((lab[:, None, :] - proto_lab[None]) ** 2).sum(-1)
    k = proto_fam[d.argmin(1)].reshape(rgba.shape[:2])
    k[rgba[..., 3] <= 128] = 7
    return k.astype(np.uint8)


def declared_colors(svg):
    """Every color the SVG names for fill, stroke or a gradient stop, plus black (the default fill)."""
    out = {(0, 0, 0)}
    for v in re.findall(r"(?:fill|stroke|stop-color|color)\s*[=:]\s*\"?\s*(#[0-9a-fA-F]{3,6}\b|[a-zA-Z]+)", svg):
        v = NAMED.get(v.lower(), v)
        if not v.startswith("#") or len(v) not in (4, 7):
            continue
        v = v[1:] if len(v) == 7 else "".join(ch * 2 for ch in v[1:])
        out.add(tuple(int(v[i : i + 2], 16) for i in (0, 2, 4)))
    return np.array(sorted(out))


def palette(rgba, svg):
    """Exact palette of one flag.

    crispEdges doesn't stop Chromium blending the edges of thin strokes, so the
    crisp render holds hundreds of colors that are just two neighbours mixed
    (Belize: 826 distinct pixel colors, 24 declared). Each pixel is therefore
    snapped to the nearest real color before counting. Real colors are the
    declared colors that actually render, plus any undeclared color that
    fills solid patches (translucent overlays, gradients)."""
    a = rgba.astype(np.int32)
    ok = a[..., 3] > 128
    key = (a[..., 0] << 16) | (a[..., 1] << 8) | a[..., 2]
    key[~ok] = -1
    px = key[ok]
    total = len(px)
    keys, inv, counts = np.unique(px, return_inverse=True, return_counts=True)
    cols = np.stack([(keys >> 16) & 255, (keys >> 8) & 255, keys & 255], -1)

    # declared colors present in the render (within 2/255 per channel, to allow for rounding)
    decl = declared_colors(svg)
    near = np.abs(cols[:, None, :] - decl[None]).max(-1)
    hit = np.array([counts[near[:, j] <= 2].sum() for j in range(len(decl))])
    cands = [tuple(c) for c in decl[hit >= PRESENT * total]]

    # undeclared colors that fill solid patches: pixel and its four neighbours identical
    solid = np.zeros_like(ok)
    solid[1:-1, 1:-1] = (
        ok[1:-1, 1:-1]
        & (key[1:-1, 1:-1] == key[:-2, 1:-1]) & (key[1:-1, 1:-1] == key[2:, 1:-1])
        & (key[1:-1, 1:-1] == key[1:-1, :-2]) & (key[1:-1, 1:-1] == key[1:-1, 2:])
    )
    sk, sn = np.unique(key[solid], return_counts=True)
    for k in sk[sn >= SOLID * total]:
        c = (int(k >> 16) & 255, int(k >> 8) & 255, int(k) & 255)
        if near[np.searchsorted(keys, k)].min() > 2:
            cands.append(c)
    cands = np.array(cands)

    # snap every distinct pixel color to its nearest real color in CIELAB
    cl = to_lab(cands)
    nearest = ((to_lab(cols)[:, None, :] - cl[None]) ** 2).sum(-1).argmin(1)
    tot = np.bincount(nearest, weights=counts, minlength=len(cands))

    # merge shades too close to tell apart, biggest first
    reps, rep_lab, rep_n = [], [], []
    for i in np.argsort(-tot):
        if tot[i] == 0:
            continue
        if rep_lab:
            d = np.sqrt(((np.array(rep_lab) - cl[i]) ** 2).sum(1))
            j = int(d.argmin())
            if d[j] < MERGE_DE:
                rep_n[j] += tot[i]
                continue
        reps.append(cands[i])
        rep_lab.append(cl[i])
        rep_n.append(tot[i])
    out = [("#%02x%02x%02x" % tuple(int(v) for v in c), n / total) for c, n in zip(reps, rep_n) if n / total >= MIN_SHARE]
    out.sort(key=lambda t: -t[1])
    return [[h, round(s, 6)] for h, s in out]


def history():
    """San Marino through time: palette + display image for each Commons drawing
    in scripts/flag_colors_history.json (rendered by render-flag-colors.mjs)."""
    src = RAW / "history"
    (OUT / "history").mkdir(exist_ok=True)
    recs = []
    for h in json.load(open("scripts/flag_colors_history.json")):
        i = h["id"]
        crisp = np.asarray(Image.open(src / "crisp" / f"{i}.png").convert("RGBA"))
        full = Image.open(src / "full" / f"{i}.png").convert("RGBA")
        full.save(OUT / "history" / f"{i}.webp", lossless=True, quality=100, method=6)
        rec = {k: v for k, v in h.items()}
        rec["aspect"] = round(full.width / full.height, 4)
        rec["palette"] = palette(crisp, (src / "svg" / f"{i}.svg").read_text())
        recs.append(rec)
        print(i, len(rec["palette"]), end="  ", flush=True)
    with open(OUT / "history.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in recs) + "\n]\n")
    print("\nwrote", len(recs), "history drawings")


if sys.argv[1:] == ["--history"]:
    history()
    sys.exit()

countries = json.load(open("scripts/flag_colors_countries.json"))
rows = (len(countries) + COLS - 1) // COLS
atlas = Image.new("RGBA", (COLS * W, rows * H), (0, 0, 0, 0))
classes = Image.new("L", (COLS * W, rows * H), 7 * 32)
ys, xs = np.mgrid[0:H, 0:W]
records = []
for i, c in enumerate(countries):
    code = c["code"]
    small = Image.open(RAW / "small" / f"{code}.png").convert("RGBA")
    a = np.asarray(small)
    k = classify(a.astype(float))
    pos = ((i % COLS) * W, (i // COLS) * H)
    atlas.paste(small, pos)
    classes.paste(Image.fromarray(k * 32, "L"), pos)  # x32 so a color-managed decode still rounds back

    share, cx, cy, rgb = [], [], [], []
    for j in range(7):
        m = k == j
        n = int(m.sum())
        share.append(round(n / (W * H), 5))
        cx.append(round(float((xs[m] + 0.5).mean() / W), 4) if n else None)
        cy.append(round(float((ys[m] + 0.5).mean() / H), 4) if n else None)
        rgb.append([int(v) for v in a[m][:, :3].mean(0).round()] if n else None)

    crisp = np.asarray(Image.open(RAW / "crisp" / f"{code}.png").convert("RGBA"))
    full = Image.open(RAW / "full" / f"{code}.png").convert("RGBA")
    full.save(OUT / "full" / f"{code}.webp", lossless=True, quality=100, method=6)
    records.append({
        "code": code,
        "name": c["name"],
        "aspect": round(full.width / full.height, 4),
        "share": share,
        "cx": cx,
        "cy": cy,
        "rgb": rgb,
        "palette": palette(crisp, (RAW / "svg" / f"{code}.svg").read_text()),
    })
    print(code, len(records[-1]["palette"]), end="  ", flush=True)

atlas.save(OUT / "atlas.png", optimize=True)
classes.save(OUT / "classes.png", optimize=True)
with open(OUT / "flags.json", "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records) + "\n]\n")
print("\nwrote", len(records), "flags")
for p in sorted(OUT.rglob("*")):
    if p.is_file() and p.parent == OUT:
        print(f"  {p}: {p.stat().st_size / 1024:.0f} KB")
print(f"  full/: {sum(p.stat().st_size for p in (OUT / 'full').iterdir()) / 1024:.0f} KB")
history()
