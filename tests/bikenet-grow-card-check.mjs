// Grow's "how it works" card, the moving parts: trip dots on step 2 (every trip, then none), the first pick on
// step 3, the zoom and wait before each step and its replay button, and that nothing is left behind by leaving a step midway, going Back, closing or reduced motion. The map
// draws to canvas, so this counts dot-colored pixels; look at the screenshots too. Exits 1 on a failed check.
//   node tests/bikenet-grow-card-check.mjs [base] [shot_dir]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { graphReady } from "./bikenet-rides.mjs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

async function open(viewport, opts = {}) {
  const page = await browser.newPage({ viewport, ...opts });
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (x) => x.type() === "error" && page.errors.push(x.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.getByRole("button", { name: "How it works: Grow from what's there" }).click();
  page.next = () => page.getByRole("button", { name: "Next", exact: true }).click();
  page.back = () => page.getByRole("button", { name: "Back", exact: true }).click();
  page.phase = (p) => page.locator(`.bbn-replay.${p}`).waitFor({ timeout: 15000 });
  page.ranks = () => page.locator(".leaflet-marker-pane .bbn-rank").count();
  page.canvases = () => page.locator("canvas.bbn-trips").count();
  // Pixels close to a color, over the canvases that match (null: no such canvas)
  page.pixels = (sel, [r, g, b]) => page.evaluate(([sel, r, g, b]) => {
    const cs = [...document.querySelectorAll(sel)];
    if (!cs.length) return null;
    let n = 0;
    for (const c of cs) {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 3] > 200 && Math.abs(d[i] - r) < 12 && Math.abs(d[i + 1] - g) < 12 && Math.abs(d[i + 2] - b) < 12) n++;
    }
    return n;
  }, [sel, r, g, b]);
  // Clearly blue pixels: today's paths at full strength (faint ones don't count)
  page.blue = () => page.evaluate(() => {
    let n = 0;
    for (const c of document.querySelectorAll(".leaflet-overlay-pane canvas")) {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 150 && d[i + 2] > d[i] + 60 && d[i + 2] > d[i + 1] + 30) n++;
    }
    return n;
  });
  page.dots = () => page.pixels("canvas.bbn-trips", [240, 140, 0]);
  return page;
}
const zoomed = (page) => page.evaluate(() => Math.max(...[...document.querySelectorAll(".leaflet-tile")].map((t) => +t.src.split("/tile/")[1].split("/")[0])));

async function motion(tag, viewport) {
  const page = await open(viewport);
  await page.phase("wait");
  await page.phase("done");
  check(await page.canvases() === 0, `${tag}: no dots on step 1`);
  await page.next();
  const t0 = Date.now();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/grow-${tag}-wait.png` });
  check(await page.canvases() === 0, `${tag}: step 2 holds still at first`);
  await page.phase("play");
  const held = Date.now() - t0;
  check(held > 1800 && held < 2800, `${tag}: for about 2 s (${held} ms)`);
  await page.waitForTimeout(1200);
  const one = await page.dots();
  await page.waitForTimeout(5400);
  const flood = await page.dots();
  await page.screenshot({ path: `${out}/grow-${tag}-trips.png` });
  await page.phase("done");
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/grow-${tag}-done.png` });
  check(one > 20 && flood > 4 * one, `${tag}: one trip, then all (${one}, ${flood} dot pixels)`);
  check(await page.canvases() === 0, `${tag}: and the riders are gone at the end`);
  await page.next();
  await page.waitForTimeout(2600);
  check(await zoomed(page) >= 15 && await page.ranks() === 0 && await page.locator(".bbn-replay.wait").count() === 1, `${tag}: step 3 zooms in first, then holds`);
  await page.phase("play");
  await page.phase("done");
  await page.waitForTimeout(400);
  check(await zoomed(page) >= 15 && await page.ranks() === 1, `${tag}: step 3 ends on the first pick, alone`);
  await page.screenshot({ path: `${out}/grow-${tag}-first.png` });
  await page.next();
  await page.waitForTimeout(3000);
  check(await zoomed(page) < 15 && await page.ranks() === 1 && await page.locator(".bbn-replay.wait").count() === 1, `${tag}: step 4 zooms out first, then holds on the first pick`);
  const before = await page.blue();
  await page.phase("play");
  await page.waitForTimeout(1100);
  const early = await page.ranks();
  await page.phase("done");
  await page.waitForTimeout(200);
  check(early < 10 && await page.ranks() === 10, `${tag}: step 4 builds the rest in order (${early} numbered picks early on, 10 at the end)`);
  const after = await page.blue();
  check(after < before + 200, `${tag}: today's paths stay faint (${before}, ${after} blue pixels)`);
  await page.next();
  await page.waitForTimeout(600);
  check(await page.locator(".bbn-replay").count() === 0, `${tag}: the last step is still, nothing to replay`);
  await page.screenshot({ path: `${out}/grow-${tag}-last.png` });
  check(!page.errors.length, `${tag}: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

async function replays() {
  const page = await open({ width: 1280, height: 800 });
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  await page.phase("wait");
  await press("Play now");
  const t0 = Date.now();
  await page.phase("play");
  check(Date.now() - t0 < 1200, "replay: pressing it during the wait plays now");
  await page.phase("done");
  await page.waitForTimeout(300);
  // Frame by frame: the lines go once, stay gone until the points have landed, then fade in (they used to flash back for a frame)
  const ink = await page.evaluate(() => new Promise((done) => {
    const c = document.querySelector(".leaflet-bbn-mesh-pane canvas, [class*='bbn-mesh'] canvas"), seen = [], t0 = performance.now();
    document.querySelector(".bbn-replay").click();
    const frame = () => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 28) n += d[i];
      seen.push([Math.round(performance.now() - t0), n]);
      performance.now() - t0 < 3200 ? requestAnimationFrame(frame) : done(seen);
    };
    requestAnimationFrame(frame);
  }));
  const gone = ink.findIndex(([, n]) => n === 0), flash = ink.slice(gone).filter(([t, n]) => t < 2000 && n > 0);
  check(gone >= 0 && !flash.length && ink[ink.length - 1][1] > 0, `replay: step 1's lines go once and don't flash back (${flash.length} stray frames of ${ink.length})`);
  await page.next();
  await page.phase("play");
  await page.waitForTimeout(3000);
  await press("Replay"); // mid-trips
  await page.phase("wait");
  check(await page.canvases() === 0, "replay: step 2 starts over");
  await page.phase("play");
  await page.waitForTimeout(500);
  check(await page.canvases() === 1, "replay: and rides again");
  await page.next();
  await page.phase("done");
  await page.waitForTimeout(400);
  const at = () => page.evaluate(() => document.querySelector(".leaflet-map-pane").style.transform);
  const stays = await at();
  await press("Replay"); // from the zoomed-in first pick
  await page.waitForTimeout(450);
  check(await page.ranks() === 0 && await zoomed(page) >= 15, "replay: step 3 goes back to before the first pick, still zoomed in");
  await page.phase("play");
  check(await at() === stays, "replay: without moving the map");
  await page.phase("done");
  await page.waitForTimeout(400);
  check(await at() === stays && await zoomed(page) >= 15 && await page.ranks() === 1, "replay: and ends on it again");
  await page.next();
  await page.phase("done");
  await press("Replay");
  await page.waitForTimeout(300);
  check(await page.ranks() === 1, "replay: step 4 goes back to the first pick alone");
  await page.phase("done");
  await page.waitForTimeout(200);
  check(await page.ranks() === 10, "replay: and builds the plan again");
  await page.back();
  check(await page.getByRole("button", { name: "Replay", exact: true }).count() === 1, "replay: Back lands on the end, ready to replay");
  check(!page.errors.length, `replay: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

async function hurried() {
  const page = await open({ width: 1280, height: 800 });
  await page.next(); // before the points have landed
  await page.phase("play");
  await page.waitForTimeout(3000);
  await page.next(); // mid-trips
  await page.waitForTimeout(700);
  await page.next(); // mid-zoom
  await page.phase("done");
  await page.waitForTimeout(200);
  check(await page.locator(".leaflet-marker-pane .bbn-rank").count() === 10 && await page.canvases() === 0, "hurried: Next through every animation still ends on the plan");
  await page.back();
  await page.waitForTimeout(1200);
  check(await page.locator(".leaflet-marker-pane .bbn-rank").count() === 1, "hurried: Back from step 4 shows the first pick alone");
  await page.back();
  await page.waitForTimeout(1500);
  check(await page.locator(".leaflet-marker-pane .bbn-rank").count() === 0 && await page.canvases() === 0, "hurried: Back to step 2 has no riders, no picks");
  await page.next();
  await page.phase("play");
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "How the plan is picked" }).click(); // mid-turn, by the header icon
  await page.waitForTimeout(2600);
  check(await page.locator(".bbn-tour").count() === 0 && await page.canvases() === 0 && await page.locator(".leaflet-marker-pane .bbn-rank").count() === 10,
    "hurried: closing mid-step leaves the plan as it was");
  check(await page.locator(".bbn-network").count() === 1, "hurried: the network icon goes back to the algorithms");
  check(await zoomed(page) < 15, "hurried: and the map on the whole town");
  check(!page.errors.length, `hurried: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

async function still() {
  const page = await open({ width: 1280, height: 800 }, { reducedMotion: "reduce" });
  await page.next();
  await page.waitForTimeout(500);
  check(await page.canvases() === 0 && await page.locator(".bbn-replay").count() === 0, "reduced motion: no wait, dots or replay");
  await page.screenshot({ path: `${out}/grow-still-trips.png` });
  await page.next();
  await page.waitForTimeout(500);
  check(await page.locator(".leaflet-marker-pane .bbn-rank").count() === 1, "reduced motion: step 3 lands on the first pick");
  await page.next();
  await page.waitForTimeout(500);
  check(await page.locator(".leaflet-marker-pane .bbn-rank").count() === 10, "reduced motion: step 4 lands on the plan");
  check(!page.errors.length, `reduced motion: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

await Promise.all([motion("desk", { width: 1280, height: 800 }), motion("phone", { width: 390, height: 844 }), replays(), hurried(), still()]);
await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
