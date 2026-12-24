// /2026/BoulderBikeNet "with BikeNetKit's plan": the page-wide Today / plan switch (opens on the plan,
// static; Today hides the green; flipping back grows it in; network numbers before any ride), each example ride today vs with each method's plan (methods
// are radios in the network pane, the ride card shows the Today / plan rows and the today/plan split table), the
// "show that" jump, and the plan on a phone.
//   node tests/bikenet-plan-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { graphReady, loadRide, RIDES } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
const flat = (s) => s.replace(/\s+/g, " ").trim();

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  return page;
}

// Green pixels on Leaflet's canvas (the suggestions are drawn there, in REC_COLOR #16a34a)
const greenPx = (page) => page.evaluate(() => {
  let n = 0;
  for (const c of document.querySelectorAll(".bbn-map canvas")) {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - 22) < 30 && Math.abs(d[i + 1] - 163) < 30 && Math.abs(d[i + 2] - 74) < 30) n++;
  }
  return n;
});
const keyMi = async (page) => +((await page.locator(".bbn-maplegend-mi").innerText().catch(() => "0")) || 0);
const checked = (page, name) => page.getByRole("radio", { name }).getAttribute("aria-checked");

// ---- Network first: opens on the plan, drawn at 20 mi without growing in ----
const page = await open({ width: 1400, height: 900 });
{
  const g0 = await greenPx(page), mi0 = await keyMi(page);
  await page.waitForTimeout(1500);
  const g1 = await greenPx(page);
  console.log(`load: switch on plan ${await checked(page, /^With BikeNetKit's plan/)} | key ${mi0} mi | green px ${g0} -> ${g1}`,
    (await checked(page, /^With BikeNetKit's plan/)) === "true" && mi0 === 20 && g0 > 1000 && Math.abs(g1 - g0) < g0 * 0.02 ? "OK static" : "FAIL");
  const nums = flat(await page.locator(".bbn-pick").innerText());
  console.log("network numbers, no pins:", nums, /Today.* \d+% connected .*plan \d+% connected/.test(nums) ? "OK" : "FAIL");
  await page.getByRole("radio", { name: /^Today/ }).click();
  await page.waitForTimeout(400);
  const gT = await greenPx(page);
  console.log(`Today: green px ${gT}`, gT < g1 * 0.02 ? "OK hidden" : "FAIL", "| key row greyed:", await page.locator(".bbn-maplegend-plan.off").count() === 1);
  await page.screenshot({ path: `${out}/p0-today.png` });
  await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
  await page.waitForTimeout(450);
  const gMid = await greenPx(page), miMid = await keyMi(page);
  await page.screenshot({ path: `${out}/p0-growing.png` });
  await page.waitForTimeout(1800);
  const gEnd = await greenPx(page), miEnd = await keyMi(page);
  console.log(`flip back: mid ${miMid} mi / ${gMid} px -> end ${miEnd} mi / ${gEnd} px`, miMid > 0 && miMid < 20 && gMid < gEnd && miEnd === 20 ? "OK grows" : "FAIL");
}

// ---- Network pane, whole plan: rank badges ----
console.log("glance (no ride): rank badges", await page.locator(".bbn-rank").count(), "| key", flat(await page.locator(".bbn-maplegend").innerText()));
const settings = () => page.getByRole("button", { name: "How the plan is picked" }).click();
await settings();
await page.waitForTimeout(1200);
console.log("rank badges on map:", await page.locator(".bbn-rank").count());
await page.screenshot({ path: `${out}/p1-network-ranks.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
console.log("rank badges after Esc:", await page.locator(".bbn-rank").count(), "(want 0)");
const label = { grow_existing: "Grow from what's there", fix: "Close the gaps", link: "Connect the pieces" };
const method = async (tool) => {
  await settings();
  await page.getByRole("radio", { name: label[tool] }).click();
  // Rows only preview; the button makes it the plan (absent when it already is)
  const use = page.getByRole("button", { name: "Use this plan" });
  if (await use.count()) await use.click();
  await page.keyboard.press("Escape");
};
const clear = async () => {
  const b = page.getByRole("button", { name: "Clear", exact: true });
  if (await b.count()) await b.click();
};

// ---- Route: each example, today vs plan, per method ----
for (let i = 0; i < RIDES.length; i++) {
  await clear();
  await loadRide(page, i);
  await page.waitForSelector(".bbn-split-dist");
  const name = (await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value))).join(" → ");
  await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
  await page.waitForSelector('.bbn-pick-row.on:has-text("With BikeNetKit")');
  console.log(`\n${name}`);
  if (i === 0) {
    await settings();
    const opts = await page.locator(".bbn-network .bbn-pick-row").count();
    console.log("  plan methods:", opts === 3 ? "3 OK" : `FAIL: ${opts}, expected 3`);
    await page.keyboard.press("Escape");
  }
  for (const tool of ["grow_existing", "fix", "link"]) {
    await method(tool);
    await page.waitForTimeout(250);
    const head = flat(await page.locator(".bbn-pick, .bbn-head-line").allInnerTexts().then((t) => t.join(" / ")));
    const plan = flat(await page.locator(".bbn-split").innerText().catch(() => ""));
    const over = await page.locator(".bbn-pick-head").evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth));
    if (over) console.log(`  FAIL ${tool}: a switch row's label and number don't fit`);
    console.log(`  ${tool}: ${head} || ${plan.slice(0, 200)}`);
  }
  await method("grow_existing");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/p3-plan-example-${i}.png` });
  await page.getByRole("radio", { name: /^Today/ }).click();
}

// "show that": jump the slider to where a ride first improves
await clear();
await loadRide(page, 1);
await page.waitForSelector(".bbn-split-dist");
await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
await page.locator(".bbn-maplegend-range").fill("1");
await page.waitForTimeout(400);
// (The "show that" line under the ride rows went with the no-change note in 5498b39.)
console.log("\nat 1 mi:", flat(await page.locator(".bbn-pick").innerText()));
await page.screenshot({ path: `${out}/p4-one-mile.png` });

// ---- Phone ----
const phone = await open({ width: 390, height: 844 });
await loadRide(phone, 0);
await phone.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
await phone.waitForSelector('.bbn-pick-row.on:has-text("With BikeNetKit")');
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/p5-phone-plan.png` });
console.log(`\nphone horizontal overflow: ${await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)}px`);

console.log("errors:", errors.length ? errors : "none");
await browser.close();
