// Smoke test for /2026/FlagScratchPad (was /2026/FlagColors): every section renders, hover readouts and
// controls respond (seven sections, the last the flag by committee), no console errors, no sideways scroll on a phone.
//   node tests/flag-colors-check.mjs <base_url> <shot_dir>
// e.g. node tests/flag-colors-check.mjs http://localhost:5197 tests/screenshots/flag-colors
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/flag-colors";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const t0 = Date.now();
  await page.goto(`${base}/2026/FlagScratchPad`);
  await page.waitForSelector(".flc-section .flc-stage canvas");
  console.log(`${viewport.width}px: data ready in ${Date.now() - t0} ms`);
  return page;
}

const sections = () => [".flc-section:nth-of-type(1)", ".flc-section:nth-of-type(2)", ".flc-section:nth-of-type(3)", ".flc-section:nth-of-type(4)", ".flc-section:nth-of-type(5)"];

// ---- Desktop ----
const page = await open({ width: 1300, height: 950 });
await page.waitForTimeout(400);
const secs = await page.$$(".flc-section");
for (let s = 0; s < 5; s++) {
  await secs[s].scrollIntoViewIfNeeded();
  const stage = await secs[s].$(".flc-stage");
  if (stage) {
    const bb = await stage.boundingBox();
    await page.mouse.move(bb.x + bb.width * 0.08, bb.y + bb.height * 0.12);
    await page.waitForTimeout(250);
  }
  if (s === 4) await page.waitForTimeout(800);
  await secs[s].screenshot({ path: `${out}/d-${s + 1}.png` });
}
console.log("who line, section 1:", await secs[0].$eval(".flc-who", (e) => e.textContent));
console.log("who line, section 3:", await secs[2].$eval(".flc-who", (e) => e.textContent));

// Section 1: cutoff slider (min and max ticks, then yellow at its average), then Top color.
await secs[0].scrollIntoViewIfNeeded();
console.log("cut label (red, avg):", await secs[0].$eval(".flc-cut-label", (e) => e.textContent));
await page.click(".flc-section >> nth=0 >> .flc-cut-tick >> text=min");
await secs[0].screenshot({ path: `${out}/d-1-cut-min.png` });
await page.click(".flc-section >> nth=0 >> .flc-cut-tick >> text=max");
console.log("cut label (red, max):", await secs[0].$eval(".flc-cut-label", (e) => e.textContent));
await secs[0].screenshot({ path: `${out}/d-1-cut-max.png` });
for (const [t, name] of [[2, "yellow"], [5, "white"], [1, "orange"]]) {
  await secs[0].$$eval(".flc-tab", (b, t) => b[t].click(), t);
  await page.waitForTimeout(100);
  await secs[0].screenshot({ path: `${out}/d-1-${name}.png` });
}
await secs[0].$$eval(".flc-tab", (b) => b[7].click());
await secs[0].screenshot({ path: `${out}/d-1-top.png` });
// Section 3: all colors.
await page.click(".flc-section >> nth=2 >> text=All colors");
await secs[2].screenshot({ path: `${out}/d-3-all.png` });
// Section 4: under 10%.
await page.click(".flc-section >> nth=3 >> .flc-seg button >> text=Every color under…");
await page.waitForTimeout(300);
await secs[3].screenshot({ path: `${out}/d-4-under.png` });
// Section 5: Ecuador, hover a small chip.
await page.click(".flc-section >> nth=4 >> .flc-chips button >> text=/^Ecuador/");
await page.waitForTimeout(800);
const chips = await secs[4].$$(".flc-chip");
await chips[Math.min(12, chips.length - 1)].hover();
await page.waitForTimeout(200);
await secs[4].screenshot({ path: `${out}/d-5-ecuador.png` });
console.log("ecuador chips:", chips.length);

// Section 7: flag by committee, each rule, plus a hover on the zoned flag.
await secs[6].scrollIntoViewIfNeeded();
const cstage = await (await secs[6].$(".flc-stage")).boundingBox();
await page.mouse.move(cstage.x + cstage.width * 0.85, cstage.y + cstage.height * 0.5);
await page.waitForTimeout(250);
console.log("committee hint:", await secs[6].$eval(".flc-hint", (e) => e.textContent));
console.log("committee verdict:", await secs[6].$eval(".flc-verdict .flc-small", (e) => e.textContent));
await secs[6].screenshot({ path: `${out}/d-7-zoned.png` });
for (const [name, label] of [["pixel", "Pixel vote"], ["stripes", "Stripes only"]]) {
  await page.click(`.flc-section >> nth=6 >> .flc-seg button >> text=${label}`);
  await page.waitForTimeout(200);
  await secs[6].screenshot({ path: `${out}/d-7-${name}.png` });
}

// ---- Phone ----
const phone = await open({ width: 390, height: 844 });
await phone.waitForTimeout(400);
await phone.screenshot({ path: `${out}/p-top.png` });
const sw = await phone.evaluate(() => document.documentElement.scrollWidth);
console.log("phone scrollWidth", sw);
const psecs = await phone.$$(".flc-section");
await psecs[0].screenshot({ path: `${out}/p-1.png` });
await psecs[4].screenshot({ path: `${out}/p-5.png` });
await psecs[6].scrollIntoViewIfNeeded();
await psecs[6].screenshot({ path: `${out}/p-7.png` });

console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no console errors");
await browser.close();
