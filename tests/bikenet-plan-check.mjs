// /2026/BoulderBikeNet "with BikeNetKit's plan": the page-wide Today / plan switch (opens on the plan,
// static; Today hides the green; flipping back grows it in; network numbers before any ride), each example ride today vs with each method's plan (methods
// are radios under ⚙ Settings, the ride card shows the Today / plan rows and the today/plan split table), the
// "show that" jump, and the plan on a phone.
//   node tests/bikenet-plan-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
const flat = (s) => s.replace(/\s+/g, " ").trim();
const N_EXAMPLES = 4; // EXAMPLES in RoutePanel.tsx; "Try an example" steps through them

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.getByRole("button", { name: "Try an example" }).and(page.locator(":not([disabled])")).waitFor({ timeout: 20000 });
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
  console.log("network numbers, no pins:", nums, /Today \d+% connected .*plan \d+% connected/.test(nums) ? "OK" : "FAIL");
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

// ---- Settings, whole network: rank badges ----
console.log("glance (no ride): rank badges", await page.locator(".bbn-rank").count(), "| key", flat(await page.locator(".bbn-maplegend").innerText()));
const settings = () => page.getByRole("button", { name: "Settings" }).click();
await settings();
await page.getByText("Show every recommendation on the map").click();
await page.waitForTimeout(1200);
console.log("rank badges on map:", await page.locator(".bbn-rank").count());
console.log("slider context:", flat(await page.locator(".bbn-range + .bbn-small").innerText()));
await page.screenshot({ path: `${out}/p1-network-ranks.png` });
await page.getByText("Show every recommendation on the map").click();
await page.keyboard.press("Escape");
const label = { grow_existing: "Grow from what's there", fix: "Close the gaps between paths", link: "Connect isolated pieces" };
const method = async (tool) => {
  await settings();
  await page.getByRole("radio", { name: label[tool] }).check();
  await page.keyboard.press("Escape");
};
const clear = async () => {
  const b = page.getByRole("button", { name: "Clear", exact: true });
  if (await b.count()) await b.click();
};

// ---- Route: each example, today vs plan, per method ----
for (let i = 0; i < N_EXAMPLES; i++) {
  await clear();
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.waitForSelector(".bbn-big");
  const name = (await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value))).join(" → ");
  await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
  await page.waitForSelector(".bbn-whose");
  console.log(`\n${name}`);
  if (i === 0) {
    await settings();
    const opts = await page.locator(".bbn-settings input[type=radio]").count();
    console.log("  plan methods:", opts === 3 ? "3 OK" : `FAIL: ${opts}, expected 3`);
    await page.keyboard.press("Escape");
    console.log("  plan label:", flat(await page.locator(".bbn-whose").innerText()));
  }
  for (const tool of ["grow_existing", "fix", "link"]) {
    await method(tool);
    await page.waitForTimeout(250);
    const head = flat(await page.locator(".bbn-pick, .bbn-head-line").allInnerTexts().then((t) => t.join(" / ")));
    const plan = flat(await page.locator(".bbn-split").innerText().catch(() => ""));
    console.log(`  ${tool}: ${head} || ${plan.slice(0, 200)}`);
  }
  await method("grow_existing");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/p3-plan-example-${i}.png` });
  await page.getByRole("radio", { name: /^Today/ }).click();
}

// "show that": jump the slider to where a ride first improves
await clear();
for (let i = 0; i < 2; i++) {
  // the counter carries on from the loop above (at 4): two clicks land on the second example
  await clear();
  await page.getByRole("button", { name: "Try an example" }).click();
}
await page.waitForSelector(".bbn-big");
await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
await page.locator(".bbn-maplegend-range").fill("1");
await page.waitForTimeout(400);
const showThat = page.locator(".bbn-head-line").getByRole("button", { name: "show that" });
if (await showThat.count()) {
  console.log("\nat 1 mi:", flat(await page.locator(".bbn-head-line").innerText()));
  await showThat.click();
  await page.waitForTimeout(400);
  console.log("after show that:", flat(await page.locator(".bbn-ride").innerText()).slice(0, 300));
} else console.log("\nat 1 mi: no 'show that' (", flat(await page.locator(".bbn-head-line").innerText()), ")");
await page.screenshot({ path: `${out}/p4-show-that.png` });

// ---- Phone ----
const phone = await open({ width: 390, height: 844 });
await phone.getByRole("button", { name: "Try an example" }).click();
await phone.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
await phone.waitForSelector(".bbn-whose");
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/p5-phone-plan.png` });
console.log(`\nphone horizontal overflow: ${await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)}px`);

console.log("errors:", errors.length ? errors : "none");
await browser.close();
