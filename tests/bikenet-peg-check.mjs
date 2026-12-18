// Drag the Street View person onto the map (desktop + phone) and screenshot the card it opens.
// node tests/bikenet-peg-check.mjs [base] [outDir]
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? ".";
const browser = await chromium.launch();

for (const [name, vp, touch] of [["desktop", { width: 1400, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const page = await browser.newPage({ viewport: vp, hasTouch: touch });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.waitForSelector(".bbn-peg-btn");
  await page.waitForTimeout(2500); // graph.json + grow-in
  const b = await page.locator(".bbn-peg-btn").boundingBox();
  const map = await page.locator(".bbn-map").boundingBox();
  const tx = map.x + map.width * 0.55, ty = map.y + map.height * (name === "phone" ? 0.3 : 0.45);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + (tx - b.x) * (i / 12), b.y + (ty - b.y) * (i / 12));
  await page.screenshot({ path: `${out}/peg-${name}-dragging.png` });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const card = await page.locator(".bbn-photo").textContent().catch(() => null);
  const href = await page.locator(".bbn-photo a").getAttribute("href").catch(() => null);
  console.log(name, "| card:", card, "|", href);
  await page.screenshot({ path: `${out}/peg-${name}.png` });
  await page.close();
}
await browser.close();
