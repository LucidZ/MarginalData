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
const METHODS = { grow: ["Grow from what's there", 5], fix: ["Close the gaps", 5], link: ["Connect the pieces", 4] };

async function run(tag, viewport, m) {
  const [name, steps] = METHODS[m], id = `${tag} ${m}`;
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (x) => x.type() === "error" && errors.push(x.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.getByRole("radio", { name }).click();
  const picked = async () => flat(await page.locator('.bbn-network [aria-checked="true"] .bbn-pick-label').innerText());
  check(await picked() === name, `${id}: picked in the switch`);
  check(await page.locator(".bbn-network .bbn-pick-net").count() === 3, `${id}: every method shows its % connected`);
  check(await page.locator(".bbn-picks tbody tr").count() === 10, `${id}: table lists 10`);
  if (m === "grow") {
    const trips = (await page.locator(".bbn-picks tbody td:nth-child(2)").allInnerTexts()).map(Number);
    check(trips[0] > 0 && trips.every((n, i) => !i || n <= trips[i - 1]), `${id}: trips fall in rank order (${trips.join(" ")})`);
  }

  // Each row has its own card. Watch it with another method picked: that must not change the plan
  check(await page.locator(".bbn-how").count() === 3, `${id}: every method has its own "How it works"`);
  const fits = await page.locator(".bbn-pick-item").evaluateAll((els) => els.every((e) => {
    const r = document.createRange();
    r.selectNodeContents(e.querySelector(".bbn-pick-desc"));
    return r.getBoundingClientRect().right <= e.querySelector(".bbn-how").getBoundingClientRect().left;
  }));
  check(fits, `${id}: the link clears the row's text`);
  const other = METHODS[m === "grow" ? "fix" : "grow"][0];
  await page.getByRole("radio", { name: other }).click();
  await page.getByRole("button", { name: `How it works: ${name}` }).click();
  check(flat(await page.locator(".bbn-tour-head").innerText()).includes(name), `${id}: the card names its method`);
  await page.waitForTimeout(500);
  const next = page.getByRole("button", { name: "Next", exact: true }), back = page.getByRole("button", { name: "Back", exact: true });
  const navY = async () => Math.round((await back.boundingBox()).y);
  const step = async () => flat(await page.locator(".bbn-tour-count").textContent());
  const ys = [];
  for (let i = 1; i <= steps; i++) {
    if (i > 1) await next.click();
    await page.waitForTimeout(i === 1 ? 1500 : m === "link" && i === 3 ? 4600 : i === 3 ? 2900 : 1500);
    ys.push(await navY());
    console.log(`     ${id} ${await step()}: ${flat(await page.locator(".bbn-tour-step").innerText())}`);
    await page.screenshot({ path: `${out}/method-${tag}-${m}-${i}.png` });
  }
  check(await page.locator(".bbn-tour h2").innerText() === "Where it falls short", `${id}: ends on where it falls short`);
  check(new Set(ys).size === 1, `${id}: Back/Next stay put (${ys.join(" ")})`);
  check(!(await next.count()) && await page.getByRole("button", { name: "Done", exact: true }).count() === 1, `${id}: the last step has Done`);
  await back.click();
  check(await step() === `${steps - 1} of ${steps}`, `${id}: Back goes back`);
  await page.getByRole("button", { name: "Step 1", exact: true }).click();
  check(await step() === `1 of ${steps}`, `${id}: a dot jumps to its step`);
  await page.locator(".bbn-tour h2").click();
  await page.keyboard.press("ArrowRight");
  check(await step() === `2 of ${steps}`, `${id}: arrow keys step`);
  if (m === "link") await page.keyboard.press("Escape");
  else await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(500);
  check(await page.locator(".bbn-tour").count() === 0 && await picked() === other, `${id}: closing returns to the pane, plan unchanged (${other})`);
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
