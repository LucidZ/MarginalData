// /2026/BoulderBikeNet on a phone: after a ride is framed, the sheet grows to show the ride card; the
// map should re-frame so both pins stay above the sheet, but not after the user has moved the map.
//   node tests/bikenet-phone-frame-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${base}/2026/BoulderBikeNet`);
await page.getByRole("button", { name: "Try an example" }).and(page.locator(":not([disabled])")).waitFor({ timeout: 20000 });
const check = async (tag) => {
  await page.waitForTimeout(1200);
  const sheetTop = (await page.locator(".bbn-panel").boundingBox()).y;
  const pins = await page.locator(".leaflet-marker-icon .bbn-pin, .bbn-pin:not(.bbn-pin-inline)").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().bottom)));
  console.log(tag, "sheet top", Math.round(sheetTop), "| pin bottoms", pins, pins.every((y) => y < sheetTop) ? "OK" : "COVERED");
  await page.screenshot({ path: `${out}/peek-${tag}.png` });
};
for (let i = 0; i < 4; i++) {
  const c = page.getByRole("button", { name: "Clear", exact: true });
  if (await c.count()) await c.click();
  await page.getByRole("button", { name: "Try an example" }).click();
  await check(`example${i}`);
}
// User zooms out with the buttons, then the switch changes the card: no re-frame (the page opens on the plan)
await page.locator(".leaflet-control-zoom-out").click();
await page.waitForTimeout(500);
const z0 = await page.evaluate(() => document.querySelector(".leaflet-proxy")?.style.transform);
await page.getByRole("radio", { name: /^Today/ }).click();
await page.waitForTimeout(800);
const z1 = await page.evaluate(() => document.querySelector(".leaflet-proxy")?.style.transform);
console.log("after user zoom + switch to Today, map unchanged:", z0 === z1);
console.log("errors:", errors.length ? errors : "none");
await browser.close();
