// /2026/BoulderBikeNet network pane (header's network icon) and its "how it works" steppers, desktop + phone.
// Pane: one switch row per method, picking one redraws the table; Grow's Trips column falls in rank order.
// Steppers: each step is a title, a sentence or two and one map stage; Next plays it, Back and the dots jump; Back and
// Next stay put from step to step; closing returns to the pane on the same method. The map draws to canvas, so check
// the screenshots too. Exits 1 on a failed check.   node tests/bikenet-methods-check.mjs [base] [shot_dir]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { graphReady } from "./bikenet-rides.mjs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const flat = (s) => s.replace(/\s+/g, " ").trim();
const METHODS = { grow: ["Grow from what's there", 5], fix: ["Close the gaps", 5], link: ["Connect the pieces", 5] };

async function run(tag, viewport, m) {
  const [name, steps] = METHODS[m], id = `${tag} ${m}`;
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (x) => x.type() === "error" && errors.push(x.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.getByRole("button", { name: "Explore the algorithms" }).click();
  await page.getByRole("radio", { name }).click();
  const picked = async () => flat(await page.locator('.bbn-network [aria-checked="true"] .bbn-pick-label').innerText());
  check(await picked() === name, `${id}: picked in the switch`);
  check(await page.locator(".bbn-network .bbn-pick-net").count() === 3, `${id}: every method shows its % connected`);
  check(await page.locator(".bbn-picks tbody tr").count() === 10, `${id}: table lists 10`);
  if (m === "grow") {
    const trips = (await page.locator(".bbn-picks tbody td:nth-child(2)").allInnerTexts()).map(Number);
    check(trips[0] > 0 && trips.every((n, i) => !i || n <= trips[i - 1]), `${id}: trips fall in rank order (${trips.join(" ")})`);
  }

  // Each row has its own card. Watch it with another method picked: that picks its row, as a preview
  check(await page.locator(".bbn-how").count() === 3, `${id}: every method has its own "How it works"`);
  const fits = await page.locator(".bbn-pick-item").evaluateAll((els) => els.every((e) => {
    const left = e.querySelector(".bbn-how").getBoundingClientRect().left;
    return [...e.querySelectorAll(".bbn-pick-label, .bbn-pick-desc")].every((x) => {
      const r = document.createRange();
      r.selectNodeContents(x);
      return r.getBoundingClientRect().right <= left;
    });
  }));
  check(fits, `${id}: the play button clears the row's text`);
  const over = await page.locator(".bbn-network .bbn-pick-head").evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
  check(over.every((x) => x <= 0), `${id}: names and numbers fit their rows (${over.join(" ")})`);
  const other = METHODS[m === "grow" ? "fix" : "grow"][0];
  await page.getByRole("radio", { name: other }).click();
  await page.getByRole("button", { name: `How it works: ${name}` }).click();
  check(flat(await page.locator(".bbn-tour-close").innerText()).includes(name), `${id}: the card names its method`);
  await page.waitForTimeout(500);
  const next = page.getByRole("button", { name: "Next", exact: true }), back = page.getByRole("button", { name: "Back", exact: true });
  const navY = async () => Math.round((await back.boundingBox()).y);
  const step = async () => flat(await page.locator(".bbn-tour-count").textContent());
  const ys = [];
  for (let i = 1; i <= steps; i++) {
    if (i > 1) await next.click();
    if (await page.locator(".bbn-replay").count()) await page.locator(".bbn-replay.done").waitFor({ timeout: 15000 }); // it waits, then plays
    else await page.waitForTimeout(2300);
    ys.push(await navY());
    console.log(`     ${id} ${await step()}: ${flat(await page.locator(".bbn-tour-step").innerText())}`);
    await page.screenshot({ path: `${out}/method-${tag}-${m}-${i}.png` });
  }
  check(await page.locator(".bbn-tour h2").innerText() === "Potential shortcomings", `${id}: ends on its potential shortcomings`);
  const sizes = await page.locator(".bbn-tour").evaluate((el) => [...new Set([...el.querySelectorAll("button, h2, p, p *")].filter((e) => e.textContent.trim()).map((e) => getComputedStyle(e).fontSize))]);
  check(sizes.length === 1, `${id}: one text size under the panel's title (${sizes.join(" ")})`);
  check(new Set(ys).size === 1, `${id}: Back/Next stay put (${ys.join(" ")})`);
  check(await page.locator(".bbn-replay").count() === 0, `${id}: nothing to replay on the last step`);
  check(!(await next.count()) && await page.getByRole("button", { name: "Done", exact: true }).count() === 1, `${id}: the last step has Done`);
  await back.click();
  check(await step() === `${steps - 1} of ${steps}`, `${id}: Back goes back`);
  await page.getByRole("button", { name: "Step 1", exact: true }).click();
  check(await step() === `1 of ${steps}`, `${id}: a dot jumps to its step`);
  await page.locator(".bbn-tour h2").click();
  await page.keyboard.press("ArrowRight");
  check(await step() === `2 of ${steps}`, `${id}: arrow keys step`);
  if (m === "link") await page.keyboard.press("Escape");
  else if (m === "fix") await page.getByRole("button", { name: "Explore the algorithms" }).click(); // the header icon
  else await page.getByRole("button", { name: `Close ${name}` }).click();
  await page.waitForTimeout(500);
  check(await page.locator(".bbn-tour").count() === 0 && await picked() === name, `${id}: closing returns to the pane, on the method watched`);
  check(await page.getByRole("button", { name: "Use this plan" }).count() === (m === "grow" ? 0 : 1), `${id}: watching only previews, the plan is unchanged`);
  if (m === "fix") {
    await page.getByRole("button", { name: `How it works: ${name}` }).click();
    await page.getByRole("button", { name: "About this map" }).click();
    check(await page.locator(".bbn-tour").count() === 0 && await page.getByRole("button", { name: "About this map" }).getAttribute("aria-pressed") === "true", `${id}: ⓘ closes the card and opens About`);
    await page.getByRole("button", { name: "Explore the algorithms" }).click();
    check(await picked() === METHODS.grow[0], `${id}: the pane is back on the plan in use`);
  }
  // Rows only preview: leaving without "Use this plan" goes back to Grow; with it, the pick stays
  if (m !== "grow") {
    const use = page.getByRole("button", { name: "Use this plan" }), route = page.getByRole("button", { name: "Explore your route" });
    const pane = page.getByRole("button", { name: "Explore the algorithms" });
    const planRow = async () => flat(await page.locator('.bbn-pick .bbn-pick-label:has-text("BikeNetKit")').innerText());
    await page.getByRole("radio", { name: METHODS.grow[0] }).click();
    check(await use.count() === 0, `${id}: Grow is in use, no button`);
    await page.getByRole("radio", { name }).click();
    check(await use.count() === 1, `${id}: a preview offers "Use this plan"`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/method-${tag}-${m}-preview.png` });
    if (m === "fix") await page.keyboard.press("Escape");
    else await route.click();
    check(await planRow() === "With BikeNetKit's plan", `${id}: leaving a preview keeps the plan`);
    await pane.click();
    check(await picked() === METHODS.grow[0], `${id}: the pane reopens on the plan in use`);
    await page.getByRole("radio", { name }).click();
    await use.click();
    check(await page.getByText("✓ Plan in use").count() === 1, `${id}: the button says it's in use`);
    await page.waitForTimeout(400);
    check(await page.locator(".bbn-picks tbody tr").count() === 10 && await page.locator(".bbn-picks").isVisible(), `${id}: the table stays`);
    await page.screenshot({ path: `${out}/method-${tag}-${m}-used.png` });
    await route.click();
    check(/\((gaps|pieces)\)/.test(await planRow()), `${id}: "Use this plan" sticks (${await planRow()})`);
  }
  check(!errors.length, `${id}: no page errors ${errors.join(" | ")}`);
  await page.close();
}

const VIEWS = [["desk", { width: 1400, height: 900 }], ["phone", { width: 390, height: 844 }]];
await Promise.all(VIEWS.flatMap(([tag, vp]) => Object.keys(METHODS).map((m) => run(tag, vp, m))));
await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
