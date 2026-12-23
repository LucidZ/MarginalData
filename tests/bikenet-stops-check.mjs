// /2026/BoulderBikeNet stops (via points) from the From/To list, the way a maps app does it, on a phone:
// "+ Add stop" opens an empty row (no keyboard pop: the map is right there), a map tap fills it, the
// ride goes through it and the row names it; a long press on the map adds another into the stretch
// nearest it; tapping a stop's marker doesn't remove it (stray taps), its ✕ in the list does. On a
// desktop, the empty row takes a search. Ride 2 (Conestoga St -> Manhattan MS) is the one where
// Protected Paths' time budget falls back to the Painted Lanes ride, so a stop is how to reach the path.
//   node tests/bikenet-stops-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
let failed = 0;
const ok = (name, pass, extra = "") => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!pass) failed++;
};
const metres = ([a, b], [c, d]) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos((a * Math.PI) / 180));
const through = (ln, p) => Math.min(...ln.map((q) => metres(q, p)));

async function open(viewport, touch) {
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await loadRide(page, 2);
  await page.waitForTimeout(1500);
  const bbn = (f, arg) => page.evaluate(([src, a]) => new Function("b", "a", `return (${src})(b, a)`)(window.__bbn, a), [f.toString(), arg]);
  return { page, bbn, vias: () => bbn((b) => b.vias), line: () => bbn((b) => b.line("plan")), px: (ll) => bbn((b, x) => b.px(x), ll) };
}

// A spot on the map, clear of the sheet: `d` px to the side of the ride, near the top of what's visible
async function spotBeside({ page, line, px }, d) {
  const top = (await page.locator(".bbn-panel").boundingBox()).y;
  const ln = await line();
  for (let i = 3; i < ln.length - 3; i++) {
    const [x, y] = await px(ln[i]);
    if (y > 120 && y < top - 60 && x > 60 && x < 330) return [x + d, y];
  }
  return null;
}

// Phone
{
  const P = await open({ width: 390, height: 844 }, true);
  const { page } = P;
  const add = page.getByRole("button", { name: "+ Add stop" });
  ok("phone: + Add stop under From/To", (await add.count()) === 1);
  await add.click();
  const row = page.getByPlaceholder("Add stop: search or tap the map");
  ok("phone: an empty stop row opens", (await row.count()) === 1);
  ok("phone: no keyboard pop (row not focused)", !(await row.evaluate((el) => el === document.activeElement)));
  await page.screenshot({ path: `${out}/stops-phone-empty-row.png` });
  const spot = await spotBeside(P, 60);
  ok("phone: found a map spot clear of the sheet", !!spot, JSON.stringify(spot));
  await page.touchscreen.tap(...spot);
  await page.waitForTimeout(800);
  let v = await P.vias();
  ok("phone: map tap fills the stop", v.length === 1, JSON.stringify(v));
  ok("phone: the ride goes through it", v.length === 1 && through(await P.line(), v[0]) < 1);
  ok("phone: the empty row is gone", (await row.count()) === 0);
  const label = await page.locator(".bbn-fromto .bbn-search").nth(1).locator("input").inputValue();
  ok("phone: the stop's row names it", /Near |Dropped pin/.test(label), label);
  ok("phone: one stop marker on the map", (await page.locator(".leaflet-marker-icon .bbn-via").count()) === 1);
  await page.screenshot({ path: `${out}/stops-phone-one.png` });

  // A long press (the contextmenu Leaflet raises on touch) adds a second stop
  const spot2 = await spotBeside(P, -70);
  await page.evaluate(([x, y]) => {
    document.querySelector(".bbn-map").dispatchEvent(new MouseEvent("contextmenu", { clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, spot2);
  await page.waitForTimeout(800);
  v = await P.vias();
  ok("phone: long press adds a stop", v.length === 2, JSON.stringify(v));
  const ln = await P.line();
  ok("phone: ride goes through both", v.every((p) => through(ln, p) < 1));
  ok("phone: two stop rows", (await page.getByRole("button", { name: "Remove this stop" }).count()) === 2);

  // Tapping a stop's marker leaves it
  const [mx, my] = await P.px(v[0]);
  await page.touchscreen.tap(mx, my);
  await page.waitForTimeout(500);
  ok("phone: tapping a stop marker doesn't remove it", (await P.vias()).length === 2);

  // ✕ in the list removes one
  await page.getByRole("button", { name: "Remove this stop" }).first().click();
  await page.waitForTimeout(800);
  ok("phone: ✕ removes the stop", (await P.vias()).length === 1 && (await page.locator(".leaflet-marker-icon .bbn-via").count()) === 1);
  await page.screenshot({ path: `${out}/stops-phone-after-remove.png` });
  await page.close();
}

// Desktop: the empty row takes a search
{
  const P = await open({ width: 1400, height: 1000 }, false);
  const { page } = P;
  await page.getByRole("button", { name: "+ Add stop" }).click();
  const row = page.getByPlaceholder("Add stop: search or tap the map");
  ok("desktop: the empty stop row is focused", await row.evaluate((el) => el === document.activeElement));
  await row.fill("Arapahoe Ridge Park");
  await page.waitForSelector(".bbn-results li");
  await page.locator(".bbn-results li").first().click();
  await page.waitForTimeout(800);
  const v = await P.vias();
  ok("desktop: a searched place becomes the stop", v.length === 1 && through(await P.line(), v[0]) < 1, JSON.stringify(v));
  const name = await page.locator(".bbn-fromto .bbn-search").nth(1).locator("input").inputValue();
  ok("desktop: the stop row keeps the searched name", /Arapahoe Ridge Park/.test(name), name);
  await page.screenshot({ path: `${out}/stops-desktop-search.png` });
  await page.getByRole("button", { name: "+ Add stop" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  ok("desktop: Cancel closes an empty row", (await row.count()) === 0 && (await P.vias()).length === 1);
  await page.close();
}

console.log("errors:", errors.length ? errors : "none");
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
