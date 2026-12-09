// /2026/BoulderBikeNet tour, Fix and Link steps. Fix: contact dots, then gray candidate gaps, then picks in rank
// order, scaffolding fades, zoom to the example; "Show it" zooms to gap #1. Link: pieces two-tone, connections in
// order with the card's share counting up, then the example. The map draws to canvas, so check the screenshots.
//   node tests/bikenet-fixlink-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch();
const flat = (s) => s.replace(/\s+/g, " ").trim();
for (const [tag, viewport] of [["desk", { width: 1400, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.waitForSelector(".bbn-list li");
  await page.getByRole("button", { name: /Take the 1-minute tour/ }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForTimeout(300);
  }
  // Fix
  let t0 = Date.now();
  for (const at of [800, 1900, 3400, 4600, 5600, 7000]) {
    await page.waitForTimeout(at - (Date.now() - t0));
    console.log(tag, "fix", at, "ms: ranks", await page.locator(".bbn-rank").count());
    await page.screenshot({ path: `${out}/fix-${tag}-${at}.png` });
  }
  console.log(tag, "fix card:", flat(await page.locator(".bbn-tour").innerText()).slice(0, 900));
  for (const d of await page.locator(".bbn-tour details summary").all()) await d.click();
  await page.screenshot({ path: `${out}/fix-${tag}-details.png`, fullPage: true });
  await page.getByRole("button", { name: "Show it" }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/fix-${tag}-show1.png` });
  // Show it mid-animation: replay, then Show it while gray is up
  await page.getByRole("button", { name: "replay the animation" }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Show it" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/fix-${tag}-show-mid.png` });
  // Link
  await page.getByRole("button", { name: "Next" }).click();
  t0 = Date.now();
  for (const at of [600, 1600, 2200, 3200, 5400, 7000]) {
    await page.waitForTimeout(at - (Date.now() - t0));
    console.log(tag, "link", at, "ms:", flat(await page.locator(".bbn-tour .bbn-delta").innerText()));
    await page.screenshot({ path: `${out}/link-${tag}-${at}.png` });
  }
  console.log(tag, "link card:", flat(await page.locator(".bbn-tour").innerText()).slice(0, 900));
  for (const d of await page.locator(".bbn-tour details summary").all()) await d.click();
  await page.screenshot({ path: `${out}/link-${tag}-details.png`, fullPage: true });
  // Next leaves the pieces layer: agree step shows the regular protected network
  await page.getByRole("button", { name: "Next" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/link-${tag}-next.png` });
  // Back to Fix and skip: everything cleared
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/fix-${tag}-skip.png` });
  console.log(tag, "errors", errors);
}
await browser.close();
