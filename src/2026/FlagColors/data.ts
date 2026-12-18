import { useEffect, useState } from "react";

// Built by scripts/render-flag-colors.mjs + scripts/generate_flag_colors_data.py.
export const ATLAS_URL = "/data/flag-colors/atlas.png";
const CLASSES_URL = "/data/flag-colors/classes.png";
const FLAGS_URL = "/data/flag-colors/flags.json";
const COMMITTEE_URL = "/data/flag-colors/committee.png"; // scripts/generate_flag_committee.py
export const fullUrl = (code: string) => `/data/flag-colors/full/${code}.webp`;

export const FAMILIES = ["red", "orange", "yellow", "green", "blue", "white", "black"] as const;
export type Family = (typeof FAMILIES)[number];
export const SWATCH: Record<Family, string> = {
  red: "#ce1126",
  orange: "#f07800",
  yellow: "#f5c400",
  green: "#00824a",
  blue: "#1f4fa8",
  white: "#ffffff",
  black: "#111111",
};

// Every flag is stretched to 3:2 at this size; the atlases hold 15 per row.
export const W = 240;
export const H = 160;
export const COLS = 15;
export const NONE = 7; // class index for transparent pixels (Nepal's corners)

// Flags left out of the position maps: Nepal is the one flag that isn't a
// rectangle, and stretching its two pennants to 3:2 says little about where its
// colors sit. Palettes keep it (they have no positions).
export const NOT_RECTANGLE: readonly string[] = ["np"];
export const MIN_SHARE = 0.005; // a color under 0.5% of a flag is edge noise, not a color it uses

export interface FlagRec {
  code: string;
  name: string;
  aspect: number;
  share: number[]; // share of the flag in each family
  cx: (number | null)[]; // centroid of each family, 0-1 across
  cy: (number | null)[];
  rgb: ([number, number, number] | null)[]; // mean actual color of each family on this flag
  palette: [string, number][]; // exact colors (hex, share), largest first
}

export interface FlagData {
  flags: FlagRec[];
  N: number;
  slot: number[]; // per flag, its position in the atlas image (which always holds all flags)
  cls: Uint8Array[]; // per flag, W*H class indices
  rgba: Uint8ClampedArray[]; // per flag, W*H*4 pixels
  counts: Uint16Array[]; // per family, W*H: how many flags have that family at each pixel
  committee: Uint8Array[]; // committee flags (zoned, pixel, stripes), W*H family indices
}

async function imageData(url: string): Promise<ImageData> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

// skip: flag codes to leave out. They are dropped from flags, cls, rgba and counts
// alike, so N and every index stay consistent. The atlas image still holds every
// flag, so anything cropping it must go through slot[i], not i. The committee maps are
// precomputed over all flags and don't follow skip.
async function load(skip: readonly string[]): Promise<FlagData> {
  const [all, atlas, classes, comm] = await Promise.all([
    fetch(FLAGS_URL).then((r) => {
      if (!r.ok) throw new Error(`flags.json: HTTP ${r.status}`);
      return r.json() as Promise<FlagRec[]>;
    }),
    imageData(ATLAS_URL),
    imageData(CLASSES_URL),
    imageData(COMMITTEE_URL),
  ]);
  const keep = all.map((f, i) => [f, i] as const).filter(([f]) => !skip.includes(f.code));
  const flags = keep.map(([f]) => f);
  const N = flags.length;
  const slot = keep.map(([, i]) => i);
  const counts = FAMILIES.map(() => new Uint16Array(W * H));
  const cls: Uint8Array[] = [];
  const rgba: Uint8ClampedArray[] = [];
  for (const [, i] of keep) {
    const ox = (i % COLS) * W;
    const oy = Math.floor(i / COLS) * H;
    const k = new Uint8Array(W * H);
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      const row = ((oy + y) * atlas.width + ox) * 4;
      px.set(atlas.data.subarray(row, row + W * 4), y * W * 4);
      for (let x = 0; x < W; x++) {
        const v = Math.min(NONE, Math.round(classes.data[row + x * 4] / 32));
        k[y * W + x] = v;
        if (v < NONE) counts[v][y * W + x]++;
      }
    }
    cls.push(k);
    rgba.push(px);
  }
  const committee = [0, 1, 2].map((r) => {
    const m = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) m[p] = Math.round(comm.data[(r * W * H + p) * 4] / 32);
    return m;
  });
  return { flags, N, slot, cls, rgba, counts, committee };
}

export function useFlagData(skip: readonly string[] = []) {
  const key = skip.join(",");
  const [state, setState] = useState<{ data: FlagData | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let live = true;
    load(key ? key.split(",") : []).then(
      (data) => live && setState({ data, error: null }),
      (e: unknown) => live && setState({ data: null, error: String(e) })
    );
    return () => {
      live = false;
    };
  }, [key]);
  return state;
}

export const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
export const rgbStr = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function pct(x: number, digits = 0): string {
  const v = 100 * x;
  if (v > 0 && v < 0.1) return "<0.1%";
  return `${v.toFixed(digits)}%`;
}

export function where(x: number, y: number): string {
  const h = x < 1 / 3 ? "Hoist side" : x < 2 / 3 ? "Center" : "Fly side";
  const v = y < 1 / 3 ? "top" : y < 2 / 3 ? "middle" : "bottom";
  if (h === "Center" && v === "middle") return "Dead center";
  return `${h}, ${v}`;
}

export const pixelAt = (p: { x: number; y: number }) => Math.floor(p.y * H) * W + Math.floor(p.x * W);

// Per color: share of all flag area, flags using it, top-half and hoist-half
// leans, and where it peaks.
export function familyStats(d: FlagData) {
  return FAMILIES.map((f, j) => {
    const c = d.counts[j];
    let tot = 0;
    let topHalf = 0;
    let hoist = 0;
    let peak = 0;
    let peakAt = 0;
    for (let p = 0; p < W * H; p++) {
      const v = c[p];
      tot += v;
      if (p < (W * H) / 2) topHalf += v;
      if (p % W < W / 2) hoist += v;
      if (v > peak) {
        peak = v;
        peakAt = p;
      }
    }
    return {
      f,
      area: tot / (d.N * W * H),
      flags: d.flags.filter((r) => r.share[j] > 0.01).length,
      top: topHalf / tot,
      hoist: hoist / tot,
      peak: peak / d.N,
      peakWhere: where(((peakAt % W) + 0.5) / W, (Math.floor(peakAt / W) + 0.5) / H),
    };
  });
}
export type FamilyStat = ReturnType<typeof familyStats>[number];
