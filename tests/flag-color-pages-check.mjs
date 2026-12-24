// Smoke test for the three flag-color pages (/2026/FlagColorPropensity,
// /2026/FlagColorPalettes, /2026/FlagScratchPad): red three-step panels, top-color tab (scratch pad), a full game
// round, grid hover + "Every shade", no sideways scroll on a phone, the old
// /2026/FlagColors link redirecting, no console errors.
//   node tests/flag-color-pages-check.mjs <base_url> <shot_dir>
// e.g. node tests/flag-color-pages-check.mjs http://localhost:5197 tests/screenshots/flag-color-pages
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/flag-color-pages";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const errs = [];
const page = async (vp) => { const p = await b.newPage({ viewport: vp }); p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type()==="error" && errs.push(m.text())); return p; };
let p = await page({ width: 1300, height: 1000 });
await p.goto(base + "/2026/FlagColorPropensity"); await p.waitForSelector(".flc-steps canvas");
await (await p.$(".flc-steps")).screenshot({ path: `${out}/prop-red-steps.png` });
console.log("propensity tabs:", await p.$$eval(".flc-tab", b => b.length)); // 7: Top color hidden here
// Top color tab lives on the scratch pad's heatmap
await p.goto(base + "/2026/FlagScratchPad"); await p.waitForSelector(".flc-tab");
await p.$$eval(".flc-tab", b => b[7].click()); await p.waitForTimeout(200);
await (await p.$(".flc-figure")).screenshot({ path: `${out}/scratch-top.png` });
await p.goto(base + "/2026/FlagColorPalettes"); await p.waitForSelector(".flc-game-choice");
const g = await p.$(".flc-game"); await g.scrollIntoViewIfNeeded();
await p.click(".flc-game-choice >> nth=0"); await p.waitForTimeout(400);
await g.screenshot({ path: `${out}/game-answered.png` });
for (let k = 0; k < 10; k++) { if (!(await p.$(".flc-game-foot .flc-btn"))) await p.click(".flc-game-choice >> nth=1"); await p.click(".flc-game-foot .flc-btn"); }
await p.waitForTimeout(300);
await (await p.$(".flc-game")).screenshot({ path: `${out}/game-done.png` });
// grid: hover a tile, Flags toggle, number grouping
await p.hover(".flc-ptile >> nth=3"); console.log("cap:", await p.$eval(".flc-pgrid-cap p", e => e.textContent));
await p.click("text=Every shade ↓"); await p.waitForTimeout(800); console.log("scrollY after open:", await p.evaluate(() => scrollY));
for (const vp of [{ width: 390, height: 844 }]) {
  for (const r of ["FlagColorPalettes", "FlagColorPropensity", "FlagScratchPad"]) {
    const m = await page(vp); await m.goto(base + "/2026/" + r); await m.waitForTimeout(2500);
    const w = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); console.log(r, "phone width", w);
    if (r === "FlagColorPalettes") { await m.screenshot({ path: `${out}/phone-pal.png` }); const gg = await m.$(".flc-game"); await gg.scrollIntoViewIfNeeded(); await gg.screenshot({ path: `${out}/phone-game.png` }); }
  }
}
console.log("redirect:", await (async () => { const m = await page({ width: 800, height: 600 }); await m.goto(base + "/2026/FlagColors"); await m.waitForTimeout(500); return m.url(); })());
console.log("errors:", errs);
await b.close();
