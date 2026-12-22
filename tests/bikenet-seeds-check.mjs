// /2026/BoulderBikeNet Grow's "how it works" card (from Advanced): seed dots, then mesh, then mesh edges give way to built links;
// closing the card clears them. The map draws to canvas, so check the screenshots.   node tests/bikenet-seeds-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch();
for (const [tag, viewport] of [["desk", { width: 1400, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.getByRole("button", { name: "How the plan is picked" }).waitFor();
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.getByRole("button", { name: /how grow from what's there works/ }).click();
  const t0 = Date.now();
  for (const at of [800, 1800, 3200, 6000]) {
    await page.waitForTimeout(at - (Date.now() - t0));
    console.log(tag, at, "ms: seed pane canvas", await page.locator(".leaflet-bbn-seeds-pane canvas").count());
    await page.screenshot({ path: `${out}/seed-${tag}-${at}.png` });
  }
  for (const d of await page.locator(".bbn-tour details summary").all()) await d.click();
  await page.screenshot({ path: `${out}/seed-${tag}-details.png` });
  // Replay restarts from the city view: dots only, then the mesh, then growth
  await page.getByRole("button", { name: "replay the animation" }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/seed-${tag}-replay-800.png` });
  await page.waitForTimeout(5200);
  await page.screenshot({ path: `${out}/seed-${tag}-replay-6000.png` });
  // Done clears them
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/seed-${tag}-next.png` });
  console.log(tag, "after Done: seed canvases", await page.locator(".leaflet-bbn-seeds-pane canvas").count(), "| card open:", await page.locator(".bbn-tour").count());
  console.log(tag, "errors", errors);
}
await browser.close();
