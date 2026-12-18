// Heat explorer: each color tab moves the pin to that color's hot spot, even
// after the reader pinned somewhere else. Prints the spot + panel per tab.
//   node tests/flag-peak-pin-check.mjs <base_url> <shot_dir>
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/flag-peak-pin";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
await p.goto(base + "/2026/FlagColorPropensity");
await p.waitForSelector(".flc-figure .flc-tab");
const fig = (await p.$$(".flc-figure"))[0];
await fig.scrollIntoViewIfNeeded();
const read = () => fig.evaluate((f) => ({
  where: f.querySelector(".flc-where")?.textContent,
  hint: f.querySelector(".flc-hint")?.textContent,
}));
console.log("initial", await read());
const tabs = await fig.$$(".flc-tab");
const sb = await (await fig.$(".flc-stage")).boundingBox();
for (let t = 0; t < tabs.length; t++) {
  // pin somewhere arbitrary first, then switch tab
  await p.mouse.click(sb.x + 0.5 * sb.width, sb.y + 0.5 * sb.height);
  await tabs[t].click();
  await p.waitForTimeout(80);
  const name = await tabs[t].innerText();
  console.log(name, await read());
  await fig.screenshot({ path: `${out}/${t}-${name.toLowerCase().replace(/\s+/g, "-")}.png` });
}
console.log("errors", errs);
await b.close();
