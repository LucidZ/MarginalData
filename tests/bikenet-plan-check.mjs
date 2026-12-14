// /2026/BoulderBikeNet "with the plan built": each example ride today vs with each method's plan (methods
// are radios under ⚙ Settings, the ride card shows the headline, Details the slider and the change), the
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

// ---- Settings, whole network: rank badges ----
const page = await open({ width: 1400, height: 900 });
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
  await page.getByRole("button", { name: "With the plan built" }).click();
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
    await page.locator(".bbn-details").evaluate((d) => (d.open = true));
    const head = flat(await page.locator(".bbn-head-line").innerText());
    const plan = flat(await page.locator(".bbn-plan").innerText().catch(() => ""));
    console.log(`  ${tool}: ${head} || ${plan.slice(0, 200)}`);
  }
  await method("grow_existing");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/p3-plan-example-${i}.png` });
  await page.getByRole("button", { name: "Today", exact: true }).click();
}

// "show that": jump the slider to where a ride first improves
await clear();
for (let i = 0; i < 2; i++) {
  // the counter carries on from the loop above (at 4): two clicks land on the second example
  await clear();
  await page.getByRole("button", { name: "Try an example" }).click();
}
await page.waitForSelector(".bbn-big");
await page.getByRole("button", { name: "With the plan built" }).click();
await page.locator(".bbn-details").evaluate((d) => (d.open = true));
await page.locator(".bbn-plan .bbn-range").fill("1");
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
await phone.getByRole("button", { name: "With the plan built" }).click();
await phone.waitForSelector(".bbn-whose");
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/p5-phone-plan.png` });
console.log(`\nphone horizontal overflow: ${await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)}px`);

console.log("errors:", errors.length ? errors : "none");
await browser.close();
