// /2026/BoulderBikeNet dashed lines: Today shows no other-style lines; with
// BikeNetKit's plan, today's route is dashed and the switch's Today row shows a dashed line sample (only when
// it leaves the planned route); the picked row shows a solid sample.
//   node tests/bikenet-ghost-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
const flat = (s) => s.replace(/\s+/g, " ").trim();
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${base}/2026/BoulderBikeNet`);
await graphReady(page);
// The map draws to canvas, so the dashed lines are checked by eye in the screenshots
const todayRow = page.getByRole("radio", { name: /^Today/ });
const planRow = page.getByRole("radio", { name: /^With BikeNetKit's plan/ });
const dashed = (row) => row.locator(".bbn-linesample line[stroke-dasharray]").count();
const solid = (row) => row.locator(".bbn-linesample line:not([stroke-dasharray])").count().then((n) => n > 0);

await loadRide(page, 0);
await todayRow.click(); // the page opens on the plan
await page.waitForTimeout(1200);
console.log("Today picked: today row solid", await solid(todayRow), "| plan row sample", (await planRow.locator(".bbn-linesample svg").count()) > 0, "(want true, false)");
await page.screenshot({ path: `${out}/ghost-today-default.png` });

for (let i = 0; i < 8; i++) {
  if (i) {
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await loadRide(page, i);
  }
  await planRow.click();
  await page.waitForTimeout(1800);
  console.log(`example ${i} plan: today row dashed = ${await dashed(todayRow)} | plan row solid = ${await solid(planRow)} | ${flat(await page.locator(".bbn-pick").innerText())}`);
  await page.screenshot({ path: `${out}/ghost-plan-${i}.png` });
  await todayRow.click();
  await page.waitForTimeout(600);
  console.log(`example ${i} today: today row dashed = ${await dashed(todayRow)} (want 0)`);
}
console.log("errors:", errors.length ? errors : "none");
await browser.close();
