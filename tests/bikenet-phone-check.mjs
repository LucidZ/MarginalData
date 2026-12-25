// /2026/BoulderBikeNet's phone layout, at an iPhone's size with Safari's address bar showing: search over the map's
// top edge, the answer in the bottom sheet, the map key behind a button. Runs in Chromium and in WebKit (Safari's engine).
//   node tests/bikenet-phone-check.mjs <base_url> <shot_dir>
import { chromium, webkit, devices } from "playwright";
import { graphReady } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(name, engine) {
  const browser = await engine.launch();
  const lines = [], errors = [];
  const ok = (what, pass, extra = "") => {
    lines.push(`${pass ? "PASS" : "FAIL"} ${name}: ${what}${extra !== "" ? ` (${extra})` : ""}`);
    if (!pass) failed++;
  };
  const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 664 } });
  ctx.setDefaultTimeout(8000);
  const open = async () => {
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/2026/BoulderBikeNet`);
    await graphReady(page);
    await page.waitForTimeout(1200);
    return page;
  };
  const page = await open();
  const box = (s) => page.locator(s).first().boundingBox();
  const shot = (n) => page.screenshot({ path: `${out}/phone-${name}-${n}.png` });
  const px = (ll) => page.evaluate((x) => window.__bbn.px(x), ll);
  const focused = () => page.evaluate(() => document.activeElement?.placeholder ?? "");
  const bar = () => page.locator(".bbn-top-bar");
  const settle = () => page.waitForTimeout(900);
  // Between the search bar and the sheet
  const inView = async (pts) => {
    const top = (await box(".bbn-top")), sheet = await box(".bbn-panel");
    return pts.every(([x, y]) => x > 0 && x < 390 && y > top.y + top.height && y < sheet.y);
  };

  // On arrival
  const [n, s] = [await px([40.06, -105.25]), await px([39.978, -105.25])];
  ok("the town sits between the search bar and the sheet", await inView([n, s]), `${Math.round(s[1] - n[1])} px tall`);
  ok("and fills it", s[1] - n[1] > 270);
  ok("no map key over the map", (await page.locator(".bbn-maplegend").count()) === 0);
  const pick = await box(".bbn-pick");
  ok("both networks' numbers in view", pick.y + pick.height <= 664);
  await shot("1-arrive");

  // Search, end to end
  await bar().tap();
  ok("the bar opens typing into From", /^From/.test(await focused()));
  const small = await page.locator(".bbn-top input").evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
  ok("boxes are 16px or more (iOS zooms the page in under that)", small === 0);
  await page.keyboard.type("boulder high");
  await page.locator(".bbn-results li").first().tap();
  ok("then moves on to To", /^To/.test(await focused()));
  await page.keyboard.type("centennial mid");
  await page.locator(".bbn-results li").first().tap();
  await settle();
  ok("then folds up to one line", (await page.locator(".bbn-top-open").count()) === 0 && /Boulder High.*Centennial/s.test(await bar().innerText()));
  const bars = await box(".bbn-pick");
  ok("the ride's result is in view", (await page.locator(".bbn-pick .bbn-bar").count()) === 2 && bars.y + bars.height <= 664);
  ok("headed by its time and length", /^\d+ min\s*[\d.]+ mi$/.test((await page.locator(".bbn-sum").innerText()).trim()), await page.locator(".bbn-sum").innerText());
  const ride = async () => {
    const ll = await page.evaluate(() => [...window.__bbn.line("plan"), ...window.__bbn.line("today")].map(window.__bbn.px));
    return [await inView(ll), Math.round(Math.max(...ll.map((p) => p[1])) - Math.min(...ll.map((p) => p[1])))];
  };
  let [seen, tall] = await ride();
  ok("the whole ride is framed", seen, `${tall} px tall`);
  // Neither map button sits on the ride
  const clear = async () => {
    const ll = await page.evaluate(() => [...window.__bbn.line("plan"), ...window.__bbn.line("today")].map(window.__bbn.px));
    const btns = [await box(".bbn-round"), await box(".bbn-peg-btn")];
    return ll.every(([x, y]) => btns.every((b) => x < b.x - 6 || y < b.y - 6 || y > b.y + b.height + 6));
  };
  ok("clear of the map's buttons", await clear());
  await shot("2-ride");

  // Tapping a filled box doesn't search for its own label
  await bar().tap();
  await page.locator(".bbn-top input").first().tap();
  await page.waitForTimeout(200);
  ok("no list over the card until something is typed", (await page.locator(".bbn-results").count()) === 0);
  await page.getByRole("button", { name: "Done" }).tap();

  // The map key, from its button
  await page.getByRole("button", { name: "Map layers" }).tap();
  const painted = page.locator(".bbn-layers input[type=checkbox]").nth(1);
  await painted.tap();
  ok("layers open from the button and switch", await painted.isChecked());
  await shot("3-layers");
  await page.touchscreen.tap(60, 200);
  await page.waitForTimeout(300);
  ok("a map tap closes them", (await page.locator(".bbn-layers").count()) === 0);

  // The sheet: a short pull on the rows opens it, and doesn't also press the row under the finger
  const pull = async (from, to) => {
    await page.mouse.move(195, from);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(195, from + ((to - from) * k) / 6);
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  const h0 = (await box(".bbn-panel")).height, today = await page.locator(".bbn-pick-row").first().boundingBox();
  await pull(today.y + 15, today.y - 40);
  const h1 = (await box(".bbn-panel")).height;
  ok("a short pull on the sheet raises it", h1 > h0 + 60, `${Math.round(h0)} -> ${Math.round(h1)}`);
  ok("without pressing the row", (await page.locator(".bbn-pick-row.on").innerText()).startsWith("With"));
  const head = await box(".bbn-title");
  await pull(head.y + 18, head.y + 90);
  ok("the title row pulls it back down", Math.abs((await box(".bbn-panel")).height - h0) < 2);
  await page.locator(".bbn-pick-row").first().tap();
  await page.waitForTimeout(300);
  ok("a tap still picks a row", (await page.locator(".bbn-pick-row.on").innerText()).startsWith("Today"));
  await page.locator(".bbn-pick-row").nth(1).tap();

  // Clear, then plot by tapping the map
  await page.getByRole("button", { name: "Clear the ride" }).tap();
  await page.waitForTimeout(2200);
  ok("clearing brings the town back", await inView([await px([40.06, -105.25]), await px([39.978, -105.25])]));
  await page.touchscreen.tap(...(await px([40.02638, -105.27693])));
  await page.waitForTimeout(500);
  ok("one tap sets A and asks for B", /Where to\?/.test(await bar().innerText()), (await bar().innerText()).replace(/\s+/g, " "));
  await page.touchscreen.tap(...(await px([40.01344, -105.27581])));
  await settle();
  [seen, tall] = await ride();
  ok("the second frames the ride", seen && tall > 200, `${tall} px tall`);
  await shot("4-tapped");
  // This one heads for the bottom-right corner, where the Street View person is
  await page.getByRole("button", { name: "Clear the ride" }).tap();
  await page.waitForTimeout(1500);
  await page.touchscreen.tap(...(await px([40.0225, -105.262])));
  await page.waitForTimeout(400);
  await page.touchscreen.tap(...(await px([39.996, -105.235])));
  await settle();
  ok("a ride to the bottom-right corner is clear of them too", (await ride())[0] && (await clear()));
  await shot("5-corner");

  // Panels
  for (const [label, sel] of [["How the plan is picked", ".bbn-network"], ["About this map", ".bbn-about"]]) {
    await page.getByRole("button", { name: label }).tap();
    await page.waitForTimeout(400);
    const p = await box(".bbn-panel");
    ok(`"${label}" opens at half height`, (await page.locator(sel).count()) === 1 && p.height > 280);
  }
  await page.getByRole("button", { name: "Back to your route" }).tap();
  await page.waitForTimeout(400);
  ok("and back to the ride", (await page.locator(".bbn-sum").count()) === 1);
  ok("nothing wider than the screen", (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);

  // Addresses that arrive after the street graph still turn the search on
  for (const late of ["places", "graph"]) {
    const c2 = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 664 } });
    await c2.route(new RegExp(`${late}\\.json`), async (r) => { await new Promise((s) => setTimeout(s, 2000)); await r.continue(); });
    const p2 = await c2.newPage();
    await p2.goto(`${base}/2026/BoulderBikeNet`);
    await graphReady(p2);
    await p2.locator(".bbn-top-bar").tap();
    const on = await p2.getByPlaceholder("From: search or tap the map").waitFor({ timeout: 6000 }).then(() => true, () => false);
    ok(`search works when ${late}.json comes last`, on);
    await c2.close();
  }
  ok("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(lines.join("\n"));
}

await Promise.all([run("chromium", chromium), run("webkit", webkit)]);
process.exit(failed ? 1 : 0);
