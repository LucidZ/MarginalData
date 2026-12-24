#!/usr/bin/env python3
"""
Generate the "flag by committee" maps for FlagColors (step 3; run after
scripts/generate_flag_colors_data.py, which writes the classes atlas it reads).

The committee has to use every color in proportion to its share of all flag
area (red ~30%, orange ~1.3%), and every flag votes, at every pixel, for the
color it has there. Three rules turn those ballots into one flag:

  zoned    Votes are pooled with a little blur (a vote for a spot counts a bit
           for its neighbors), then the pixels are split among the colors so
           that each color gets exactly its quota and the total number of
           agreeing votes is as large as possible. A second pass adds a bonus
           for sitting next to your own color, which pulls each color into one
           region, two at most, the second holding at least 15% of that color.
  pixel    The same quota split on the raw ballots, no blur, no bonus.
  stripes  Only stripes allowed: every order of the seven colors is tried, both
           across and down, with stripe widths set by the quotas, and the
           layout that agrees with the most flag pixels wins.

Because every color's quota is fixed, adding a constant to one color's votes
everywhere doesn't change the answer, so raw votes and "points above the usual
share" (the distinctive-color section) give the same zoned flag.

The quota split is a transport problem. It is solved through its dual: each
color gets a price, every pixel goes to the color with the highest votes minus
price, and prices are set one color at a time so that each color clears its
quota exactly. Twenty-odd sweeps reach the exact quotas.

Writes public/data/flag-colors/committee.png: the three maps stacked top to
bottom (zoned, pixel, stripes), 240x160 each, grayscale family index x32.

Requires: pillow, numpy.
    python scripts/generate_flag_committee.py
"""

import itertools
import json
import os
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).parent.parent
os.chdir(root)
OUT = Path("public/data/flag-colors")
W, H, COLS, K = 240, 160, 15, 7
P = W * H
FAMILIES = ["red", "orange", "yellow", "green", "blue", "white", "black"]

BLUR = 4.0  # px, pooling of votes
STICK = 0.3  # bonus for neighbors of your own color, in fraction-of-flags units
STICK_BLUR = 6.0  # px, reach of that bonus
MIN_REGION = 0.15  # a second region must hold at least this share of its color

# ---- ballots ----
N = len(json.loads((OUT / "flags.json").read_text(encoding="utf-8")))
atlas = np.asarray(Image.open(OUT / "classes.png"))
cls = np.stack(
    [np.minimum(K, np.round(atlas[(i // COLS) * H : (i // COLS + 1) * H, (i % COLS) * W : (i % COLS + 1) * W] / 32)) for i in range(N)]
).astype(np.uint8)
counts = np.stack([(cls == j).sum(0) for j in range(K)]).astype(float)  # K,H,W
tot = counts.sum((1, 2))
share = tot / tot.sum()
quota = np.floor(share * P).astype(int)
for j in np.argsort(-(share * P - quota))[: P - quota.sum()]:  # largest remainders
    quota[j] += 1


def blur(a, s):
    """Gaussian blur over the last two axes, reflecting at the edges."""
    r = int(3 * s)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    pad = [(0, 0)] * (a.ndim - 2)
    a = np.pad(a, pad + [(r, r), (0, 0)], mode="symmetric")
    a = sum(k[t] * a[..., t : t + a.shape[-2] - 2 * r, :] for t in range(2 * r + 1))
    a = np.pad(a, pad + [(0, 0), (r, r)], mode="symmetric")
    return sum(k[t] * a[..., t : t + a.shape[-1] - 2 * r] for t in range(2 * r + 1))


def split(V, lam=None, sweeps=25):
    """Exact-quota split of pixels among colors maximizing total votes (dual prices)."""
    V = V.reshape(K, P)
    lam = np.zeros(K) if lam is None else lam.copy()
    for t in range(300):
        for j in range(K):
            margin = V[j] - np.delete(V - lam[:, None], j, 0).max(0)
            q = quota[j]
            top = np.partition(margin, P - q - 1)[P - q - 1 :]  # q+1 largest
            top.sort()
            lam[j] = (top[0] + top[1]) / 2
        m = (V - lam[:, None]).argmax(0)
        off = np.bincount(m, minlength=K) - quota
        if t + 1 >= sweeps and not off.any():
            break
    # Backstop for near-ties: move the cheapest pixels from over- to under-quota colors.
    while off.any():
        j, k = int(np.argmax(off)), int(np.argmin(off))
        cand = np.nonzero(m == j)[0]
        p = cand[np.argmin(V[j, cand] - V[k, cand])]
        m[p] = k
        off[j] -= 1
        off[k] += 1
    return m.reshape(H, W), lam


def regions(mask):
    """4-connected components: label image and sizes (label 1..n)."""
    lab = np.zeros(mask.shape, int)
    sizes = [0]
    for y0, x0 in zip(*np.nonzero(mask)):
        if lab[y0, x0]:
            continue
        c = len(sizes)
        lab[y0, x0] = c
        q = deque([(y0, x0)])
        s = 0
        while q:
            y, x = q.popleft()
            s += 1
            for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = c
                    q.append((yy, xx))
        sizes.append(s)
    return lab, np.array(sizes)


def agree(m):
    return (cls == m[None]).mean((1, 2))


# ---- zoned ----
V = blur(counts, BLUR) / N
m, lam = split(V)
ban = np.zeros((K, H, W), bool)
for rnd in range(6):
    for _ in range(12):  # let the shapes settle
        bonus = STICK * blur(np.eye(K)[m].transpose(2, 0, 1), STICK_BLUR)
        m, lam = split(np.where(ban, -9.0, V + bonus), lam, 8)
    # then forbid each color its specks: keep its biggest region, plus a second
    # one only if it holds a fair share of the color
    banned = 0
    for j in range(K):
        lab, sz = regions(m == j)
        order = np.argsort(-sz[1:]) + 1
        keep = set(order[:1]) | {c for c in order[1:2] if sz[c] >= MIN_REGION * quota[j]}
        for c in order:
            if c not in keep:
                ban[j] |= lab == c
                banned += sz[c]
    print(f"zoned round {rnd + 1}: {banned} px in specks")
    if not banned:
        break
zoned = m
for j, f in enumerate(FAMILIES):
    print(f"zoned {f:6s} {regions(zoned == j)[1].size - 1} region(s)")

# ---- pixel ----
pixel, _ = split(counts / N, None, 40)

# ---- stripes ----
colsum = counts.sum(1)  # K,W: votes per column
rowsum = counts.sum(2)  # K,H
best = (-1.0, None, None)
for axis, sums, L in ((1, colsum, W), (0, rowsum, H)):
    cum = np.concatenate([np.zeros((K, 1)), np.cumsum(sums, 1)], 1)
    for order in itertools.permutations(range(K)):
        edges = np.round(np.cumsum([0] + [share[j] for j in order]) * L).astype(int)
        score = sum(cum[j, edges[t + 1]] - cum[j, edges[t]] for t, j in enumerate(order))
        if score > best[0]:
            best = (score, axis, order, edges)
_, axis, order, edges = best
stripes = np.zeros((H, W), int)
for t, j in enumerate(order):
    if axis == 1:
        stripes[:, edges[t] : edges[t + 1]] = j
    else:
        stripes[edges[t] : edges[t + 1], :] = j
print("stripes", "down" if axis == 1 else "across", [FAMILIES[j] for j in order])

for name, mm in (("zoned", zoned), ("pixel", pixel), ("stripes", stripes)):
    a = agree(mm)
    print(f"{name:8s} mean agreement {a.mean():.3f}, best {a.max():.2f}, worst {a.min():.3f}")
print(f"plurality (no quotas) mean agreement {counts.max(0).sum() / N / P:.3f}")

out = np.concatenate([zoned, pixel, stripes]).astype(np.uint8) * 32
Image.fromarray(out, "L").save(OUT / "committee.png", optimize=True)
print("wrote", OUT / "committee.png")
