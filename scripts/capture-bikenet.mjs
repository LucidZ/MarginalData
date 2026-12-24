// Records BoulderBikeNet with one end of a ride being dragged in a loop around town (pose and path in og-recipes.mjs).
//
//   node scripts/capture-bikenet.mjs <dev_server_url> [--card] [--out=<dir>]
//
// default:  the whole page, for sharing on its own -> <out>/bikenet-drag.mp4 (out: tests/screenshots/bikenet-drag)
// --card:   the homepage hover video, the map alone, starting on the OG still -> public/og/boulder-bike-net.mp4
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { framesToMp4 } from "./frames-to-mp4.mjs";
import { BIKENET_LOOP, RECIPES, bikenetAt, bikenetClip, bikenetSetup } from "./og-recipes.mjs";

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith("--")) ?? "http://localhost:5173";
const card = args.includes("--card");
const out = args.find((a) => a.startsWith("--out="))?.slice(6) ?? (card ? "public/og" : "tests/screenshots/bikenet-drag");
const FPS = 20, HOLD = 0.9, LAP = 8; // seconds: still at the start, then once around

const frames = join(out, `.bikenet-frames${card ? "-card" : ""}`);
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const recipe = RECIPES["/2026/BoulderBikeNet"];
const b = await chromium.launch();
const p = await b.newPage({ viewport: card ? recipe.viewport : { width: 1280, height: 850 }, deviceScaleFactor: card ? 2 : 1.5 });
await p.goto(`${base}/2026/BoulderBikeNet`);
await bikenetSetup(p, { card });
const head = await p.evaluate(() => document.querySelector(".bbn-root").getBoundingClientRect().top);
const clip = card ? await bikenetClip(p) : { x: 0, y: head, width: 1280, height: 850 - head };

// A closed, smooth curve through the loop's points (Catmull-Rom), at an even speed
const P = await Promise.all(BIKENET_LOOP.map((ll) => bikenetAt(p, ll)));
const N = P.length, curve = [];
for (let i = 0; i < N; i++) {
  const [a0, a1, a2, a3] = [P[(i + N - 1) % N], P[i], P[(i + 1) % N], P[(i + 2) % N]];
  for (let k = 0; k < 100; k++) {
    const t = k / 100;
    curve.push([0, 1].map((j) => 0.5 * (2 * a1[j] + (a2[j] - a0[j]) * t + (2 * a0[j] - 5 * a1[j] + 4 * a2[j] - a3[j]) * t * t + (3 * a1[j] - a0[j] - 3 * a2[j] + a3[j]) * t ** 3)));
  }
}
curve.push(P[0]);
const len = [0];
for (let i = 1; i < curve.length; i++) len.push(len[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]));
const along = (s) => {
  const d = s * len.at(-1), i = Math.max(1, len.findIndex((x) => x >= d));
  const f = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
  return [0, 1].map((j) => curve[i - 1][j] + (curve[i][j] - curve[i - 1][j]) * f);
};
const ease = (t) => { const r = 0.12; return t < r ? (t * t) / (2 * r * (1 - r)) : t > 1 - r ? 1 - ((1 - t) ** 2) / (2 * r * (1 - r)) : (t - r / 2) / (1 - r); };

let n = 0;
const name = (i) => join(frames, `f${String(i).padStart(4, "0")}.png`);
await p.screenshot({ path: name(n++), clip });
for (let i = 1; i < HOLD * FPS; i++) copyFileSync(name(0), name(n++));
const steps = LAP * FPS;
for (let i = 1; i < steps; i++) { // the last step would be the first frame again
  await p.mouse.move(...along(ease(i / steps)));
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await p.screenshot({ path: name(n++), clip });
}
await b.close();
const file = join(out, card ? "boulder-bike-net.mp4" : "bikenet-drag.mp4");
await framesToMp4(frames, file, card ? { fps: FPS, width: 800, bitrate: 900_000 } : { fps: FPS, width: 1600, bitrate: 6_000_000 });
if (!process.env.KEEP_FRAMES) rmSync(frames, { recursive: true, force: true });
