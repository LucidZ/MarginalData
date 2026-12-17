// /2026/BoulderBikeNet dashed lines: Today shows no other-style lines unless Settings turns them on; with the plan
// built, today's route is dashed and the Details legend names it (only when it leaves the planned route).
//   node tests/bikenet-ghost-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${base}/2026/BoulderBikeNet`);
await page.getByRole("button", { name: "Try an example" }).and(page.locator(":not([disabled])")).waitFor({ timeout: 20000 });
// The map draws to canvas, so the dashed lines are checked by eye in the screenshots
const legendRow = () => page.locator(".bbn-legend div", { hasText: "Your route today" }).count();

await page.getByRole("button", { name: "Try an example" }).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/ghost-today-default.png` });

// Settings checkbox brings the other styles back
await page.locator('button[aria-label*="etting"], button[title*="etting"]').first().click();
const box = page.getByLabel("Show the other styles on the map");
console.log("styles checkbox checked by default:", await box.isChecked(), "(want false)");
await box.check();
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/ghost-today-styles.png` });
await box.uncheck();
await page.getByRole("button", { name: "Done" }).click();

for (let i = 0; i < 8; i++) {
  if (i) {
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.getByRole("button", { name: "Try an example" }).click();
  }
  await page.getByRole("button", { name: "With the plan built" }).click();
  await page.waitForTimeout(1200);
  const det = page.locator(".bbn-details");
  if (!(await det.evaluate((d) => d.open))) await det.locator("summary").click();
  console.log(`example ${i} plan: legend row = ${await legendRow()}`);
  await page.screenshot({ path: `${out}/ghost-plan-${i}.png` });
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.waitForTimeout(600);
  console.log(`example ${i} today: legend row = ${await legendRow()} (want 0)`);
}
console.log("errors:", errors.length ? errors : "none");
await browser.close();
