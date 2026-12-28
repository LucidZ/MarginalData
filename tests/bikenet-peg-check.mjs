// Street View person: drag it onto the map with no pins (must not drop a pin), drag the standing
// person somewhere else, drop it in the empty foothills (nothing should happen), then plot an example
// ride and drop it on the route (title "Your route", facing the direction of travel). Then close the card
// and click the route line and an empty spot: neither may open Street View (only the person does).
// Phone run uses real touch events. Exits 1 on a failed check. node tests/bikenet-peg-check.mjs [base] [outDir]
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? ".";
const browser = await chromium.launch();
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

async function run(name, vp, touch) {
  const page = await browser.newPage({ viewport: vp, hasTouch: touch, isMobile: touch });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  page.setDefaultTimeout(4000); // state() looks for a card that is often rightly missing
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.waitForSelector(".bbn-peg-btn");
  await page.waitForTimeout(3000); // graph.json + grow-in

  const drag = async (from, to, shot) => {
    const steps = 16, pt = (i) => ({ x: from.x + (to.x - from.x) * (i / steps), y: from.y + (to.y - from.y) * (i / steps) });
    if (cdp) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
      for (let i = 1; i <= steps; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(i)] });
      if (shot) await page.screenshot({ path: `${out}/peg-${name}-${shot}.png` });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let i = 1; i <= steps; i++) await page.mouse.move(pt(i).x, pt(i).y);
      if (shot) await page.screenshot({ path: `${out}/peg-${name}-${shot}.png` });
      await page.mouse.up();
    }
    await page.waitForTimeout(500);
  };
  const centre = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const state = async (label) => {
    const card = await page.locator(".bbn-photo b").textContent().catch(() => "(no card)");
    const href = await page.locator(".bbn-photo a").first().getAttribute("href").catch(() => "");
    const pins = await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value)).catch(() => []);
    const arrow = await page.locator(".bbn-peg-stand .bbn-peg-dir").getAttribute("style").catch(() => "(no arrow)");
    console.log(`${name} ${label}: card="${card}" ${href?.match(/heading=\d+/)?.[0] ?? ""} arrow=${arrow} pins=${JSON.stringify(pins)}`);
  };
  const map = await page.locator(".bbn-map").boundingBox();
  const at = (fx, fy) => ({ x: map.x + map.width * fx, y: map.y + map.height * fy });

  await drag(await centre(".bbn-peg-btn"), at(0.55, name === "phone" ? 0.3 : 0.45), "dragging");
  await state("drop, no pins");
  await page.screenshot({ path: `${out}/peg-${name}-dropped.png` });
  await drag(await centre(".bbn-peg-stand .bbn-peg-man"), at(0.62, name === "phone" ? 0.22 : 0.55));
  await state("re-dragged");
  await drag(await centre(".bbn-peg-btn"), at(0.08, 0.45));
  await state("dropped in foothills (should be unchanged)");

  await graphReady(page);
  await loadRide(page, 0);
  await page.waitForTimeout(1500);
  // A point on the plotted route: protected-path blue on the overlay canvas, inside a white casing
  const pinBox = async (t) => page.locator(".leaflet-marker-pane .bbn-pin").filter({ hasText: t }).first().boundingBox();
  const [pa, pb] = [await pinBox("A"), await pinBox("B")];
  const box = { x0: Math.min(pa.x, pb.x), x1: Math.max(pa.x, pb.x) + 26, y0: Math.min(pa.y, pb.y), y1: Math.max(pa.y, pb.y) + 26 };
  const onRoute = await page.evaluate((box) => {
    const c = document.querySelector(".leaflet-overlay-pane canvas"), g = c.getContext("2d");
    const { width: W, height: H } = c, d = g.getImageData(0, 0, W, H).data, r = c.getBoundingClientRect();
    const blue = (x, y) => { const i = 4 * (y * W + x); return Math.abs(d[i] - 31) < 12 && Math.abs(d[i + 1] - 78) < 12 && Math.abs(d[i + 2] - 156) < 12; };
    const s = W / r.width, step = Math.max(2, Math.round(2 * s));
    const ys = Math.max(0, Math.round((box.y0 - r.top) * s)), ye = Math.min(H, Math.round((box.y1 - r.top) * s));
    const xs = Math.max(0, Math.round((box.x0 - r.left) * s)), xe = Math.min(W, Math.round((box.x1 - r.left) * s));
    for (let y = Math.round((ys + ye) / 2); y < ye; y += step)
      for (let x = xs; x < xe; x += step) {
        let ok = true;
        for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) ok = blue(x + Math.round(dx * s), y + Math.round(dy * s));
        // ...inside the route's white casing (only the route has one): white 5 px out on two sides
        const white = (dx, dy) => { const i = 4 * ((y + Math.round(dy * s)) * W + x + Math.round(dx * s)); return d[i] > 247 && d[i + 1] > 247 && d[i + 2] > 247 && d[i + 3] > 200; };
        if (ok) ok = [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, -4], [4, -4], [-4, 4]].filter(([a, b]) => white(a, b)).length >= 2;
        const p = { x: r.left + x / s, y: r.top + y / s };
        if (ok && document.elementFromPoint(p.x, p.y)?.closest(".bbn-map") && !document.elementFromPoint(p.x, p.y)?.closest(".leaflet-control, .bbn-maplegend, .bbn-photo")) return p;
      }
    return null;
  }, box);
  if (!onRoute) throw new Error("no route pixel found");
  await drag(await centre(".bbn-peg-btn"), onRoute, "route-dragging");
  await state("drop on route near A");
  check(/^Your route/.test(await page.locator(".bbn-photo b").textContent().catch(() => "")), `${name}: person on the route opens the card`);
  const note = await page.locator(".bbn-photo-note").textContent().catch(() => "");
  check(touch ? note === "Opens in a new tab." : note === "Opens in a new window. Close it to come back here.", `${name}: card says where it opens ("${note}")`);
  await page.screenshot({ path: `${out}/peg-${name}-route.png` });
  // Back onto the same spot moving south: on the route it must still face the direction of travel
  {
    const from = await centre(".bbn-peg-stand .bbn-peg-man");
    const up = { x: onRoute.x, y: onRoute.y - 80 };
    if (cdp) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (up.x - from.x) * i / 8, y: from.y + (up.y - from.y) * i / 8 }] });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: up.x, y: up.y + 80 * i / 8 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(up.x, up.y, { steps: 8 });
      await page.mouse.move(onRoute.x, onRoute.y, { steps: 8 });
      await page.mouse.up();
    }
    await page.waitForTimeout(500);
    await state("same spot, dragged southward");
  }
  // Clicks no longer open Street View: not on the route line, not on an empty spot once both pins are set
  await page.locator(".bbn-photo-close").click();
  await page.waitForTimeout(200);
  const tap = async (p) => {
    if (cdp) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(400);
  };
  const pinsBefore = await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value));
  await tap(onRoute);
  await state("route line clicked");
  check(!(await page.locator(".bbn-photo").count()), `${name}: route-line click opens no card`);
  await tap(at(0.7, name === "phone" ? 0.25 : 0.3));
  await state("empty spot clicked, two pins");
  check(!(await page.locator(".bbn-photo").count()), `${name}: map click after two pins opens no card`);
  const pinsAfter = await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value));
  check(JSON.stringify(pinsBefore) === JSON.stringify(pinsAfter), `${name}: clicks leave the pins alone`);
  await page.close();
}

await Promise.all([
  run("desktop", { width: 1400, height: 900 }, false),
  run("phone", { width: 390, height: 844 }, true),
]);
await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
