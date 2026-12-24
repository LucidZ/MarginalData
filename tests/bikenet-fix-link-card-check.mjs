// Fix's and Link's "how it works" cards, the moving parts: every moving step frames the map, holds still, plays and can be
// replayed; Fix's ride dots go out and are gone at the end; Link's biggest jump turns its piece dark; Back, closing midway
// and reduced motion leave nothing behind. The map draws to canvas, so this counts pixels; look at the screenshots too.
//   node tests/bikenet-fix-link-card-check.mjs [base] [shot_dir]      Exits 1 on a failed check.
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
const DESK = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };

async function open(name, viewport, opts = {}) {
  const page = await browser.newPage({ viewport, ...opts });
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (x) => x.type() === "error" && page.errors.push(x.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.getByRole("button", { name: `How it works: ${name}` }).click();
  page.press = (b) => page.getByRole("button", { name: b, exact: true }).click();
  page.phase = (p) => page.locator(`.bbn-replay.${p}`).waitFor({ timeout: 15000 });
  page.shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
  page.ranks = () => page.locator(".leaflet-marker-pane .bbn-rank").allInnerTexts();
  page.riders = () => page.locator("canvas.bbn-trips").count();
  // Pixels near a color over the canvases of a pane (or `sel`)
  page.pixels = (sel, [r, g, b]) => page.evaluate(([sel, r, g, b]) => {
    let n = 0;
    for (const c of document.querySelectorAll(sel)) {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 3] > 200 && Math.abs(d[i] - r) < 14 && Math.abs(d[i + 1] - g) < 14 && Math.abs(d[i + 2] - b) < 14) n++;
    }
    return n;
  }, [sel, r, g, b]);
  page.ink = (pane) => page.evaluate((pane) => {
    let n = 0;
    for (const c of document.querySelectorAll(`.leaflet-${pane}-pane canvas`)) {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) n += d[i];
    }
    return Math.round(n / 255);
  }, pane);
  // Each step: still for ~2 s, then it plays
  page.holds = async (tag) => {
    const t0 = Date.now();
    await page.phase("wait");
    await page.phase("play");
    const ms = Date.now() - t0;
    check(ms > 1500 && ms < 4600, `${tag}: holds before it plays (${ms} ms)`);
  };
  return page;
}

async function fix(tag, viewport) {
  const page = await open("Close the gaps", viewport), id = `${tag} fix`;
  await page.holds(`${id} 1`);
  await page.phase("done");
  check(await page.ink("bbn-seeds") > 3000, `${id} 1: the meeting points are on the map`);
  await page.press("Next");
  await page.holds(`${id} 2`);
  await page.waitForTimeout(1500);
  await page.shot(`fix-${tag}-2-one`);
  const one = [await page.ink("bbn-over"), await page.ink("bbn-mesh")];
  await page.phase("done");
  await page.waitForTimeout(200);
  const all = [await page.ink("bbn-over"), await page.ink("bbn-mesh")];
  check(one[0] > 30 && one[1] === 0 && all[0] === 0 && all[1] > 3000, `${id} 2: one gap on its own, then all of them (${one} -> ${all} px)`);
  await page.shot(`fix-${tag}-2`);
  await page.press("Next");
  await page.holds(`${id} 3`);
  await page.waitForTimeout(1500);
  await page.shot(`fix-${tag}-3-one`);
  await page.waitForTimeout(2600);
  await page.shot(`fix-${tag}-3-rides`);
  const dots = await page.pixels("canvas.bbn-trips", [240, 140, 0]);
  check(dots > 300 && !(await page.ranks()).length, `${id} 3: the rides are out, no picks yet (${dots} px)`);
  await page.phase("done");
  await page.waitForTimeout(300);
  check(await page.riders() === 0 && (await page.ranks()).length === 10, `${id} 3: ends with no riders and the picks numbered`);
  const wide = await page.ink("bbn-mesh");
  check(wide > 1.3 * all[1], `${id} 3: and wider streets (${all[1]} -> ${wide})`);
  await page.shot(`fix-${tag}-3`);
  await page.press("Next");
  await page.waitForTimeout(2600);
  check(await page.ink("bbn-mesh") === 0 && await page.locator(".bbn-rank.on").count() === 0, `${id} 4: just the picks, none in black`);
  await page.shot(`fix-${tag}-4`);
  await page.press("Next");
  await page.waitForTimeout(2400);
  check(await page.locator(".bbn-replay").count() === 0, `${id} 5: still`);
  check(!page.errors.length, `${id}: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

async function link(tag, viewport) {
  const page = await open("Connect the pieces", viewport), id = `${tag} link`;
  // Dark blue: the color of joined pieces, read off the page's own legend color
  const dark = () => page.evaluate(() => {
    let n = 0;
    for (const c of document.querySelectorAll(".leaflet-overlay-pane canvas, .leaflet-bbn-over-pane canvas")) {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 70 && d[i + 2] > 120 && d[i + 2] > d[i + 1] + 40) n++;
    }
    return n;
  });
  await page.phase("wait");
  await page.waitForTimeout(700);
  const pale = await dark();
  await page.phase("done");
  const biggest = await dark();
  check(pale < 100 && biggest > 2000, `${id} 1: every piece is pale, then the biggest turns dark (${pale} -> ${biggest} px)`);
  await page.press("Next");
  await page.holds(`${id} 2`);
  await page.waitForTimeout(450);
  await page.shot(`link-${tag}-2-pulse`);
  check(await page.ink("bbn-mesh") > 3000, `${id} 2: the biggest piece pulses`);
  await page.phase("done");
  check(await page.ink("bbn-mesh") === 0, `${id} 2: once`);
  await page.shot(`link-${tag}-2`);
  await page.press("Next");
  await page.phase("play");
  await page.phase("done");
  await page.waitForTimeout(200);
  const share = async () => +(await page.locator(".bbn-delta b").innerText()).replace("%", "");
  const before = await share();
  await page.shot(`link-${tag}-3`);
  await page.press("Next");
  await page.phase("wait");
  await page.waitForTimeout(1200);
  await page.shot(`link-${tag}-4-hold`);
  const held = [await share(), await dark()], nth = (await page.locator(".bbn-tour-step").innerText()).match(/Link (\d+)/)?.[1];
  check((await page.ranks()).includes(nth), `${id} 4: the link is numbered on the map (${nth})`);
  check(held[0] === before, `${id} 4: holds before it joins (${held[0]}%)`);
  await page.phase("play");
  await page.waitForTimeout(1500);
  await page.shot(`link-${tag}-4-wave`);
  await page.phase("done");
  await page.waitForTimeout(300);
  const after = [await share(), await dark()];
  check(after[0] >= before + 4 && after[1] > held[1] + 300, `${id} 4: then its piece turns dark (${held} -> ${after})`);
  await page.shot(`link-${tag}-4`);
  const at = () => page.evaluate(() => document.querySelector(".leaflet-map-pane").style.transform);
  const stays = await at();
  await page.press("Replay");
  await page.phase("play");
  check(await at() === stays && await share() === before, `${id} 4: replay starts over without moving the map`);
  await page.phase("done");
  await page.press("Next");
  await page.waitForTimeout(2400);
  check(!(await page.ranks()).includes(nth) && await page.locator(".bbn-replay").count() === 0, `${id} 5: still, number gone`);
  await page.shot(`link-${tag}-5`);
  check(!page.errors.length, `${id}: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

// Next, Back and closing halfway through each animation
async function hurried() {
  let page = await open("Close the gaps", DESK);
  await page.press("Next");
  await page.phase("play");
  await page.waitForTimeout(1000);
  await page.press("Next"); // mid-example
  await page.phase("play");
  await page.waitForTimeout(3500);
  await page.press("Replay"); // mid-rides
  await page.phase("wait");
  await page.waitForTimeout(100);
  check(await page.riders() === 0, "hurried fix: replay calls the riders back");
  await page.phase("play");
  await page.waitForTimeout(1500);
  await page.press("Back");
  await page.waitForTimeout(900);
  check(await page.riders() === 0 && !(await page.ranks()).length && await page.ink("bbn-seeds") > 3000 && await page.ink("bbn-mesh") > 3000, "hurried fix: Back to step 2 has the points and gaps, no riders or picks");
  await page.press("Next");
  await page.phase("play");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.waitForTimeout(700);
  check(await page.riders() === 0 && await page.ink("bbn-seeds") === 0 && await page.ink("bbn-mesh") === 0 && (await page.ranks()).length === 10, "hurried fix: closing mid-rides leaves just the plan");
  await page.getByRole("button", { name: "How it works: Connect the pieces" }).click();
  for (const _ of [1, 2, 3]) {
    await page.phase("play");
    await page.waitForTimeout(500);
    await page.press("Next");
  }
  await page.phase("play");
  await page.waitForTimeout(900);
  await page.press("Close Connect the pieces"); // mid-wave
  await page.waitForTimeout(700);
  check(await page.ink("bbn-over") === 0 && await page.ink("bbn-mesh") === 0 && await page.locator(".bbn-rank.long").count() === 0, "hurried link: closing mid-jump leaves nothing behind");
  check(!page.errors.length, `hurried: no page errors ${page.errors.join(" | ")}`);
  await page.close();
}

async function still() {
  for (const [name, id, steps] of [["Close the gaps", "fix", 5], ["Connect the pieces", "link", 5]]) {
    const page = await open(name, DESK, { reducedMotion: "reduce" });
    let clean = true;
    for (let i = 1; i <= steps; i++) {
      if (i > 1) await page.press("Next");
      await page.waitForTimeout(400);
      clean &&= await page.locator(".bbn-replay").count() === 0 && await page.riders() === 0 && await page.ink("bbn-over") === 0;
    }
    check(clean, `reduced motion ${id}: every step lands on its end, nothing to replay`);
    check(!page.errors.length, `reduced motion ${id}: no page errors ${page.errors.join(" | ")}`);
    await page.close();
  }
}

await Promise.all([fix("desk", DESK), fix("phone", PHONE), link("desk", DESK), link("phone", PHONE), hurried(), still()]);
await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
