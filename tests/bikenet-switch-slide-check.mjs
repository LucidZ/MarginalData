// The Today/plan switch: above From/To with "% connected" before a ride, slides below the ride's settings
// with "% protected" and a class bar once there is one, and slides back up on Clear. The table under it
// has no outlines and no column buttons (the switch is the only control).
//   node tests/bikenet-switch-slide-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet-switch";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
// Is the switch before From/To in the panel, or inside the ride card?
const where = (page) =>
  page.evaluate(() => {
    const pick = document.querySelector(".bbn-pick");
    const from = document.querySelector(".bbn-fromto");
    if (pick?.closest(".bbn-ride")) return "ride";
    // Phone: From/To is in the search bar over the map, so the switch is on its own in the sheet
    if (pick && document.querySelector(".bbn-top-bar")) return "above";
    if (!pick || !from) return "none";
    return pick.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING ? "above" : "other";
  });

async function run(viewport, tag) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.waitForTimeout(2500);
  const panel = page.locator(".bbn-panel");
  const shot = (name) => panel.screenshot({ path: `${out}/${tag}-${name}.png` });

  check((await where(page)) === "above", `${tag}: switch above From/To before a ride`);
  const pick0 = (await page.locator(".bbn-pick").innerText()).replace(/\s+/g, " ");
  console.log(`${tag} empty switch:`, pick0);
  check(/connected/.test(pick0) && !/protected/.test(pick0), `${tag}: shows % connected before a ride`);
  await shot("1-empty");

  await loadRide(page, 0);
  await page.waitForSelector(".bbn-split-dist");
  await page.waitForTimeout(120);
  await shot("2-sliding");
  const anims = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.(".bbn-panel")).length);
  console.log(`${tag}: animations running in the panel mid-slide: ${anims}`);
  check(anims > 0, `${tag}: the switch slides (animations running right after the ride appears)`);
  await page.waitForTimeout(1000);
  check((await where(page)) === "ride", `${tag}: switch inside the ride card once there's a ride`);
  const pick1 = (await page.locator(".bbn-pick").innerText()).replace(/\s+/g, " ");
  console.log(`${tag} ride switch:`, pick1);
  check(/protected/.test(pick1) && !/connected/.test(pick1), `${tag}: shows % protected with a ride`);
  check((await page.locator(".bbn-pick .bbn-bar").count()) === 2, `${tag}: a class bar in each row`);
  check((await page.locator(".bbn-split th button").count()) === 0, `${tag}: table columns are not buttons`);
  const outline = await page.evaluate(() => getComputedStyle(document.querySelector(".bbn-split td.bbn-col.sel")).borderLeftWidth);
  check(outline === "0px", `${tag}: picked column not outlined (border ${outline})`);
  await shot("3-ride");

  const other = page.locator(".bbn-pick-row:not(.on)");
  await other.click();
  await page.waitForTimeout(800);
  await shot("4-other-picked");
  const selCol = await page.evaluate(() => [...document.querySelectorAll(".bbn-split th")].find((t) => t.classList.contains("sel"))?.textContent);
  console.log(`${tag}: bold column after switching: ${selCol}`);

  await page.getByRole("button", { name: /^Clear( the ride)?$/ }).click();
  await page.waitForTimeout(1000);
  check((await where(page)) === "above", `${tag}: switch back above From/To after Clear`);
  await shot("5-cleared");
  await page.close();
}

await run({ width: 1400, height: 900 }, "desktop");
await run({ width: 390, height: 844 }, "phone");
check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
process.exit(failed ? 1 : 0);
