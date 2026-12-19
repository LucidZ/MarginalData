// /2026/BoulderBikeNet via points: drag the route mid-line to add one (desktop). The ride (today and with
// the plan) goes through it; clicking it removes it and the ride goes back; Swap reverses the vias; Clear
// drops them; a press on the line without a move adds nothing; on a phone the line doesn't drag.
//   node tests/bikenet-via-check.mjs <base_url> <shot_dir>
// Reads the ride's lines from window.__bbn (dev builds only: the map draws to canvas).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const ok = (name, pass, extra = "") => console.log(`${pass ? "PASS" : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);

const bbn = (f, arg) => page.evaluate(([src, a]) => new Function("b", "a", `return (${src})(b, a)`)(window.__bbn, a), [f.toString(), arg]);
const line = (which) => bbn((b, w) => b.line(w), which);
const vias = () => bbn((b) => b.vias);
const px = (ll) => bbn((b, x) => b.px(x), ll);
const metres = ([a, b], [c, d]) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos((a * Math.PI) / 180));
const through = (ln, p) => Math.min(...ln.map((q) => metres(q, p)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Drag from the point a share of the way along the planned line, `d` px to its side
async function dragLine(share, d = 140) {
  const ln = await line("plan");
  const i = Math.floor(ln.length * share);
  const [x, y] = await px(ln[i]);
  const [x2, y2] = await px(ln[Math.min(i + 3, ln.length - 1)]);
  const len = Math.hypot(x2 - x, y2 - y) || 1;
  const nx = -(y2 - y) / len, ny = (x2 - x) / len; // perpendicular
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(x + (nx * d * k) / 12, y + (ny * d * k) / 12);
  await page.mouse.up();
  await page.waitForTimeout(700);
}

await page.goto(`${base}/2026/BoulderBikeNet`);
await page.getByRole("button", { name: "Try an example" }).and(page.locator(":not([disabled])")).waitFor({ timeout: 20000 });
await page.getByRole("button", { name: "Try an example" }).click();
await page.waitForTimeout(1500);
const plan0 = await line("plan"), today0 = await line("today");
const pins = () => page.locator(".leaflet-marker-icon .bbn-pin").count();
ok("ride plotted", plan0.length > 0 && today0.length > 0, `${plan0.length} / ${today0.length} points`);

// A press without a move adds nothing (hover first: the tooltip names the gesture)
{
  const [x, y] = await px(plan0[Math.floor(plan0.length / 2)]);
  await page.mouse.move(x, y);
  await page.waitForTimeout(300);
  ok("hover tooltip names the drag", /Drag to change the route/.test(await page.locator(".leaflet-tooltip").innerText().catch(() => "")));
  await page.screenshot({ path: `${out}/via-hover.png` });
  await page.mouse.click(x, y);
  await page.waitForTimeout(400);
  ok("click on the line adds no via", (await vias()).length === 0 && (await pins()) === 2);
}

await dragLine(0.5);
let v = await vias();
const plan1 = await line("plan"), today1 = await line("today");
ok("drag adds one via", v.length === 1 && (await page.locator(".bbn-via").count()) === 1, JSON.stringify(v));
if (v.length !== 1) {
  await page.screenshot({ path: `${out}/via-fail.png` });
  console.log("errors:", errors);
  process.exit(1);
}
ok("still two pins (release dropped no pin)", (await pins()) === 2);
ok("plan route goes through the via", through(plan1, v[0]) < 1, `${through(plan1, v[0]).toFixed(1)} m`);
ok("today route goes through the via", through(today1, v[0]) < 1, `${through(today1, v[0]).toFixed(1)} m`);
ok("both routes changed", !same(plan1, plan0) && !same(today1, today0));
await page.screenshot({ path: `${out}/via-one.png` });

// Drag the via itself: the ride follows
{
  const [x, y] = await px(v[0]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(x + 8 * k, y + 6 * k);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const w = await vias();
  ok("dragging the via moves it, ride follows", w.length === 1 && !same(w[0], v[0]) && through(await line("plan"), w[0]) < 1);
  v = w;
}

// Click the via: gone, and the ride goes back
{
  const [x, y] = await px(v[0]);
  await page.mouse.click(x, y);
  await page.waitForTimeout(700);
  ok("click removes the via", (await vias()).length === 0 && (await page.locator(".bbn-via").count()) === 0);
  ok("ride back to the original", same(await line("plan"), plan0) && same(await line("today"), today0));
}

// Two vias, then Swap reverses them
await dragLine(0.3);
await dragLine(0.75, -140);
v = await vias();
ok("two vias", v.length === 2, JSON.stringify(v));
await page.screenshot({ path: `${out}/via-two.png` });
await page.getByRole("button", { name: /Swap/ }).click();
await page.waitForTimeout(700);
const sw = await vias();
ok("Swap reverses the vias", same(sw, [...v].reverse()));
const planSw = await line("plan");
ok("swapped plan route through both vias", sw.every((p) => through(planSw, p) < 1));

// Today mode: the line still drags
await page.getByRole("radio", { name: /^Today/ }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Clear", exact: true }).click();
await page.waitForTimeout(300);
ok("Clear drops the vias", (await vias()).length === 0 && (await page.locator(".bbn-via").count()) === 0);
console.log("errors:", errors.length ? errors : "none");

// Phone: dragging the line pans the map, adds no via
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await phone.goto(`${base}/2026/BoulderBikeNet`);
await phone.getByRole("button", { name: "Try an example" }).and(phone.locator(":not([disabled])")).waitFor({ timeout: 20000 });
await phone.getByRole("button", { name: "Try an example" }).click();
await phone.waitForTimeout(1500);
{
  const b = (f, a) => phone.evaluate(([src, x]) => new Function("b", "a", `return (${src})(b, a)`)(window.__bbn, x), [f.toString(), a]);
  const ln = await b((w) => w.line("plan"));
  const [x, y] = await b((w, p) => w.px(p), ln[Math.floor(ln.length / 2)]);
  await phone.mouse.move(x, y);
  await phone.mouse.down();
  for (let k = 1; k <= 10; k++) await phone.mouse.move(x + 10 * k, y);
  await phone.mouse.up();
  await phone.waitForTimeout(500);
  ok("phone: no via from dragging the line", (await b((w) => w.vias)).length === 0);
}
await browser.close();
