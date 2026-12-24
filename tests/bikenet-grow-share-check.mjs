// Grow on switch: flipping Today -> plan grows the plan from 0 mi, and the plan row's "% connected" counts up
// with the map key's miles — from today's % at 0 mi to the full plan's % — never ahead of the map.
//   node tests/bikenet-grow-share-check.mjs <base_url>
import { chromium } from "playwright";
import { graphReady } from "./bikenet-rides.mjs";

const base = process.argv[2] ?? "http://localhost:5173";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
await page.goto(`${base}/2026/BoulderBikeNet`);
await graphReady(page);
await page.waitForTimeout(2000);
const read = () =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll(".bbn-pick-row")].map((r) => parseInt(r.querySelector(".bbn-pick-net b")?.textContent ?? "", 10));
    const mi = parseFloat(document.querySelector(".bbn-maplegend-mi")?.textContent ?? "NaN");
    return { today: rows[0], plan: rows[1], mi, t: performance.now() };
  });
const full = await read();
console.log("before flip:", full);
await page.locator(".bbn-pick-row").nth(0).click();
await page.waitForTimeout(400);
await page.locator(".bbn-pick-row").nth(1).click();
const samples = [];
for (let i = 0; i < 40; i++) {
  samples.push(await read());
  await page.waitForTimeout(40);
}
console.log(samples.map((s) => `${s.mi}mi:${s.plan}%`).join("  "));
const first = samples[0], last = samples[samples.length - 1];
check(first.mi < full.mi && first.plan < full.plan, "plan % starts below the full plan's while the map is still growing");
check(samples.some((s) => s.plan === full.today && s.mi <= 1), "plan % equals today's near 0 mi");
check(samples.every((s, i) => i === 0 || (s.plan >= samples[i - 1].plan && s.mi >= samples[i - 1].mi)), "miles and % only go up");
check(last.mi === full.mi && last.plan === full.plan, "ends on the full plan's miles and %");
// Frame pacing during the grow
await page.locator(".bbn-pick-row").nth(0).click();
await page.waitForTimeout(400);
const gaps = await page.evaluate(async () => {
  document.querySelectorAll(".bbn-pick-row")[1].click();
  const ts = [];
  await new Promise((res) => {
    const f = (t) => (ts.push(t), ts.length < 90 ? requestAnimationFrame(f) : res());
    requestAnimationFrame(f);
  });
  const d = ts.slice(1).map((t, i) => t - ts[i]);
  return { max: Math.max(...d), mean: d.reduce((a, b) => a + b, 0) / d.length };
});
console.log("frame gaps during grow (ms):", gaps);
check(errors.length === 0, `no page errors ${errors.join(" | ")}`);
await browser.close();
process.exit(failed ? 1 : 0);
