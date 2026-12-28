// /2026/BoulderBikeNet app shell: on desktop, scrolling the panel never scrolls the page (map stays put);
// on a phone the panel is a bottom sheet over a full-height map (title row / peek / half / full, tap or drag the handle;
// the stops themselves are bikenet-sheet-check's). The peek fits the title and the Today / plan switch; From/To is in the
// search card over the map (bikenet-phone-check).
//   node tests/bikenet-shell-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
const rect = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
}, sel);

async function open(viewport, opts = {}) {
  const page = await browser.newPage({ viewport, ...opts });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  return page;
}

// ---- Desktop: a ride makes the panel long; wheel the panel well past its end ----
const page = await open({ width: 1350, height: 640 });
await loadRide(page, 0);
await page.waitForSelector(".bbn-split-dist");
await page.waitForTimeout(800);
const map0 = await rect(page, ".bbn-mapwrap");
console.log("desktop map", map0, "| viewport 640");
await page.mouse.move(150, 400);
for (let i = 0; i < 15; i++) await page.mouse.wheel(0, 400);
await page.waitForTimeout(400);
const map1 = await rect(page, ".bbn-mapwrap");
const body = await page.evaluate(() => {
  const b = document.querySelector(".bbn-panel-body");
  return { scrollY: window.scrollY, panelScroll: b.scrollTop, panelMax: b.scrollHeight - b.clientHeight };
});
console.log("after panel wheel: map", map1, body, map1.top === map0.top && body.scrollY === 0 ? "OK map fixed" : "FAIL map moved");
await page.screenshot({ path: `${out}/shell-1-desktop-scrolled.png` });

// ---- Phone ----
const phone = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true });
await phone.waitForTimeout(800);
const sheet = () => rect(phone, ".bbn-panel");
const inSheet = async (sel) => {
  const s = await sheet(), r = await rect(phone, sel);
  return r.top >= s.top && r.bottom <= s.bottom;
};
console.log("phone map", await rect(phone, ".bbn-mapwrap"), "sheet (peek)", await sheet(),
  "| switch in peek:", await inSheet(".bbn-pick"), "(want true)");
await phone.screenshot({ path: `${out}/shell-2-phone-peek.png` });
// Before a ride the peek shows all there is, so a tap puts the sheet away and the next brings it back
await phone.locator(".bbn-handle").click();
await phone.waitForTimeout(400);
console.log("tap -> title row", await sheet());
await phone.screenshot({ path: `${out}/shell-3-phone-min.png` });
await phone.locator(".bbn-handle").click();
await phone.waitForTimeout(400);
console.log("tap -> back", await sheet(), "| switch still in it:", await inSheet(".bbn-pick"), "(want true)");

// Drag the handle down to the title row
const h = await phone.locator(".bbn-handle").boundingBox();
await phone.mouse.move(h.x + h.width / 2, h.y + 10);
await phone.mouse.down();
for (let y = h.y + 10; y < 780; y += 40) await phone.mouse.move(h.x + h.width / 2, y);
await phone.mouse.up();
await phone.waitForTimeout(400);
console.log("dragged down -> sheet", await sheet());

// A ride on the phone: the peek ends under the switch's ride rows, which show from the top
await loadRide(phone, 0);
await phone.waitForTimeout(1500);
console.log("ride -> sheet", await sheet(), "| switch in sheet:", await inSheet(".bbn-pick"), "| panel scrollTop",
  await phone.evaluate(() => document.querySelector(".bbn-panel-body").scrollTop));
await phone.screenshot({ path: `${out}/shell-5-phone-route.png` });
// This tall, one stop up fits the whole ride card, so the next tap goes back to the peek
for (const [tag, what] of [["up", "the whole card"], ["back", "peek"]]) {
  await phone.locator(".bbn-handle").click();
  await phone.waitForTimeout(400);
  console.log(`tap -> ${what}`, await sheet());
  await phone.screenshot({ path: `${out}/shell-6-phone-${tag}.png` });
}
console.log("attribution bottom", await rect(phone, ".leaflet-bottom.leaflet-right"), "| scrollY", await phone.evaluate(() => window.scrollY));

console.log("errors:", errors.length ? errors : "none");
await browser.close();
