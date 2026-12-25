// Class names with a definition behind them (Term, dotted underline) in the ride table and the map key,
// in place of ⓘ buttons: hover shows the definition (desktop), tap pins it (phone), a key term's click
// doesn't flip its layer checkbox, and opening one doesn't shift the layout.
//   node tests/bikenet-terms-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet-terms";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const popText = (page) => page.locator(".bbn-term-pop").allInnerTexts();

async function run(viewport, tag, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.waitForTimeout(2500);
  await loadRide(page, 0);
  await page.waitForSelector(".bbn-split-dist");
  await page.waitForTimeout(1200);

  const rowInfo = await page.locator(".bbn-split .bbn-info").count();
  check(rowInfo === 0, `${tag}: no ⓘ in the ride table (${rowInfo})`);
  const tableTerms = await page.locator(".bbn-split .bbn-term").allInnerTexts();
  console.log(`${tag} table terms:`, tableTerms);
  check(tableTerms.length > 0, `${tag}: table has defined terms`);

  const first = page.locator(".bbn-split .bbn-term").first();
  const before = await page.locator(".bbn-split").boundingBox();
  if (touch) await first.tap();
  else await first.hover();
  await page.waitForTimeout(150);
  const t1 = await popText(page);
  console.log(`${tag} popover:`, t1);
  check(t1.length === 1 && t1[0].length > 20, `${tag}: ${touch ? "tap" : "hover"} opens the definition`);
  const after = await page.locator(".bbn-split").boundingBox();
  check(before.height === after.height, `${tag}: table doesn't shift when it opens`);
  const pb = await page.locator(".bbn-term-pop").boundingBox();
  check(pb.x >= 0 && pb.x + pb.width <= viewport.width && pb.y >= 0 && pb.y + pb.height <= viewport.height, `${tag}: popover inside the window`);
  await page.screenshot({ path: `${out}/${tag}-table.png` });
  if (touch) await page.mouse.click(5, viewport.height / 2);
  else await page.mouse.move(viewport.width / 2, viewport.height - 5);
  await page.waitForTimeout(150);
  check((await popText(page)).length === 0, `${tag}: closes on ${touch ? "tap elsewhere" : "mouse out"}`);

  // Phone: the key is behind the layers button
  if (touch) await page.getByRole("button", { name: "Map layers" }).click();
  const key = page.locator(".bbn-maplegend .bbn-term");
  if ((await key.count()) && (await key.first().isVisible())) {
    console.log(`${tag} key terms:`, await key.allInnerTexts());
    const painted = page.locator(".bbn-maplegend .bbn-term", { hasText: "Painted" });
    const box = page.locator(".bbn-maplegend input[type=checkbox]").nth(1);
    const was = await box.isChecked();
    await painted.click();
    await page.waitForTimeout(150);
    check((await box.isChecked()) === was, `${tag}: clicking a key term doesn't flip its layer`);
    const t2 = await popText(page);
    console.log(`${tag} key popover:`, t2);
    check(t2.length === 1 && /paint/i.test(t2[0]), `${tag}: key term pins the painted definition`);
    await page.screenshot({ path: `${out}/${tag}-key.png` });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    check((await popText(page)).length === 0, `${tag}: Esc closes it`);
  } else console.log(`${tag}: map key not visible here`);
  await ctx.close();
}

await run({ width: 1280, height: 800 }, "desktop", false);
await run({ width: 390, height: 844 }, "phone", true);
await browser.close();
check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors.slice(0, 3)) : ""}`);
process.exit(failed ? 1 : 0);
