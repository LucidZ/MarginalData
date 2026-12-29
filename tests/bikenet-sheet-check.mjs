// /2026/BoulderBikeNet's phone sheet, at three iPhone sizes with Safari's address bar showing and one without, in Chromium and WebKit:
// it pulls down to its title row, the algorithms open with all three in view, and wherever there's more below, the
// sheet's edge runs through the middle of a line (so it never looks finished when it isn't).
//   node tests/bikenet-sheet-check.mjs <base_url> <shot_dir>
import { chromium, webkit, devices } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const SIZES = { small: [375, 553], mid: [390, 664], large: [430, 739], tall: [390, 844] };
let failed = 0;

async function run(browser, engine, size) {
  const [width, height] = SIZES[size], id = `${engine} ${size}`;
  const lines = [], errors = [];
  const ok = (what, pass, extra = "") => {
    lines.push(`${pass ? "PASS" : "FAIL"} ${id}: ${what}${extra !== "" ? ` (${extra})` : ""}`);
    if (!pass) failed++;
  };
  const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width, height } });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.waitForTimeout(1200);
  const box = (s) => page.locator(s).first().boundingBox();
  const sheet = async () => (await box(".bbn-panel")).height;
  const shot = (n) => page.screenshot({ path: `${out}/sheet-${engine}-${size}-${n}.png` });
  const settle = () => page.waitForTimeout(900);
  const pull = async (dy) => {
    const h = await box(".bbn-handle"), y = h.y + 10;
    await page.mouse.move(width / 2, y);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(width / 2, y + (dy * k) / 6);
    await page.mouse.up();
    await settle();
  };
  const tapHandle = async () => {
    await page.locator(".bbn-handle").click();
    await settle();
  };
  // What the screen's bottom edge does to the sheet's content: "cut" (through the middle half of a line of text or a
  // row), "end" (nothing more below) or "clean" (there's more, and nothing shows it)
  const edge = () => page.evaluate(() => {
    const H = innerHeight, body = document.querySelector(".bbn-panel-body");
    if (body.lastElementChild.getBoundingClientRect().bottom <= H) return "end";
    const cut = [...body.querySelectorAll("p, tr, .bbn-pick-row, .bbn-pref-head, .bbn-use.in-use button")].some((el) => {
      const r = el.getBoundingClientRect();
      const n = el.tagName === "P" ? Math.max(1, Math.round(r.height / (parseFloat(getComputedStyle(el).lineHeight) || r.height))) : 1;
      const at = (H - r.top) / (r.height / n);
      return at > 0 && at < n && at % 1 > 0.25 && at % 1 < 0.75;
    });
    return cut ? "cut" : "clean";
  });
  const px = (ll) => page.evaluate((x) => window.__bbn.px(x), ll);
  const inView = async (pts) => {
    const top = await box(".bbn-top"), p = await box(".bbn-panel");
    return pts.every(([x, y]) => x > 0 && x < width && y > top.y + top.height && y < p.y);
  };
  const town = async () => [await px([40.06, -105.25]), await px([39.978, -105.25])];
  const tall = (pts) => Math.round(Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])));

  // On arrival: everything's in view, so it ends cleanly and doesn't open further
  const home = await sheet(), t0 = tall(await town());
  ok("arrival shows all there is", (await edge()) === "end", `${Math.round(home)} px`);
  await pull(-150);
  ok("so pulling it up springs back", Math.abs((await sheet()) - home) < 2);
  await pull(70);
  const min = await sheet();
  ok("a pull down leaves the title row", min < 80 && (await box(".bbn-title")).y + 36 <= height, `${Math.round(home)} -> ${Math.round(min)}`);
  ok("and nothing else of it to see or focus", (await page.locator(".bbn-pick").isVisible()) === false && (await page.locator(".bbn-title").isVisible()));
  const t1 = await town();
  // On the tall phone it already fills the width
  ok("the town takes the space", (await inView(t1)) && (tall(t1) > t0 + 60 || size === "tall"), `${t0} -> ${tall(t1)} px tall`);
  await shot("1-down");
  await tapHandle();
  ok("a tap on the handle brings it back", Math.abs((await sheet()) - home) < 2 && (await page.locator(".bbn-pick").isVisible()));
  ok("with the town above it", await inView(await town()));

  // The algorithms: three in view, before and after picking another, and the sheet holds still
  await page.getByRole("button", { name: "Explore the algorithms" }).tap();
  await settle();
  const rows = async () => {
    const use = page.locator(".bbn-use:not(.in-use)");
    const floor = (await use.count()) ? (await use.boundingBox()).y : height; // the pinned button's top
    // Whole rows, except on the smallest phone: there, the last one's name at least
    return (await Promise.all((await page.locator(size === "small" ? ".bbn-network .bbn-pick-head" : ".bbn-network .bbn-pick-row").all()).map((r) => r.boundingBox()))).filter((b) => b.y + b.height <= floor).length;
  };
  const algos = await sheet();
  ok("the algorithms open with all three in view", (await rows()) === 3, `${Math.round(algos)} px, ${Math.round((100 * algos) / (height - 52))}% of the page`);
  ok("and a line cut by the edge", (await edge()) === "cut");
  const badges = async () => {
    const all = await page.locator(".bbn-map .bbn-rank").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.x + r.width / 2, r.y + r.height / 2]));
    return [all.length, await inView(all)];
  };
  ok("the ten numbered links are clear of the sheet", String(await badges()) === "10,true", String(await badges()));
  await shot("2-algorithms");
  for (const i of [2, 1]) {
    await page.locator(".bbn-network .bbn-pick-row").nth(i).tap();
    await settle();
    ok(`still three with method ${i + 1} picked`, (await rows()) === 3 && Math.abs((await sheet()) - algos) < 2);
    ok(`its links too are clear of the sheet`, String(await badges()) === "10,true", String(await badges()));
  }
  await shot("3-preview");
  await page.locator(".bbn-network .bbn-pick-row").first().tap();
  // A "how it works" card and back: the card's own height, then this one again
  await page.getByRole("button", { name: /^How it works: Grow/ }).tap();
  await settle();
  ok("a card keeps Next in view", await page.getByRole("button", { name: "Next" }).isVisible() && (await box(".bbn-tour-nav")).y < height - 20);
  await page.locator(".bbn-tour-close").tap();
  await page.waitForTimeout(1500);
  ok("closing it brings the algorithms back", Math.abs((await sheet()) - algos) < 2 && String(await badges()) === "10,true");
  // A link picked from the list stays put when the sheet is pulled down to see it
  await tapHandle();
  await page.locator(".bbn-picks .bbn-link").first().tap();
  await page.waitForTimeout(1200);
  const c0 = await px([40.015, -105.255]);
  await pull(120);
  const c1 = await px([40.015, -105.255]);
  ok("a picked link holds the map still", (await sheet()) < 80 && Math.hypot(c0[0] - c1[0], c0[1] - c1[1]) < 2);

  // ⓘ
  await page.getByRole("button", { name: "About this map" }).tap();
  await settle();
  ok("ⓘ says what the page compares", /compares Boulder's protected bike network today/.test(await page.locator(".bbn-about").innerText()));
  ok("and ends or is cut, never in between", (await edge()) !== "clean", await edge());

  // A ride
  await page.getByRole("button", { name: "Explore your route" }).tap();
  await loadRide(page, 1);
  await settle();
  const ride = async () => page.evaluate(() => [...window.__bbn.line("plan"), ...window.__bbn.line("today")].map(window.__bbn.px));
  const dist = await box(".bbn-split-dist"), r0 = await ride();
  ok("a ride shows both networks and half the split's first row", (await box(".bbn-pick")).height > 0 && dist.y < height && dist.y + dist.height > height && (await edge()) === "cut");
  ok("the ride is framed above it", await inView(r0));
  await shot("4-ride");
  await pull(120);
  const r1 = await ride();
  ok("pulled down it still says time and length", (await sheet()) < 80 && /^\d+ min\s*[\d.]+ mi$/.test((await page.locator(".bbn-sum").innerText()).trim()));
  ok("and the ride takes the space", (await inView(r1)) && tall(r1) > tall(r0), `${tall(r0)} -> ${tall(r1)} px tall`);
  await shot("5-ride-down");
  await tapHandle();
  // Up through its stops: each ends mid-line or at the end
  const seen = [];
  for (let last = 0; (await sheet()) > last; ) {
    last = await sheet();
    seen.push(`${Math.round(last)} ${await edge()}`);
    if (seen.length > 3) break;
    await tapHandle();
  }
  // The small phone's sheet is full before the end, and scrolls from there
  ok("the top stop shows the rest", /end$/.test(seen[seen.length - 1]) || size === "small", seen[seen.length - 1]);
  ok("no stop hides that there's more", seen.length > 1 && !seen.some((s) => /clean/.test(s)), seen.join(", "));
  ok("no page errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
  console.log(lines.join("\n"));
}

const engines = { chromium: await chromium.launch(), webkit: await webkit.launch() };
await Promise.all(Object.entries(engines).flatMap(([name, b]) => Object.keys(SIZES).map((s) => run(b, name, s).catch((e) => { failed++; console.log(`FAIL ${name} ${s}: ${e.message}`); }))));
await Promise.all(Object.values(engines).map((b) => b.close()));
console.log(failed ? `${failed} check(s) failed` : "all passed");
process.exit(failed ? 1 : 0);
