// The usage counts (stats.ts): which names go to Umami, each once per page load, and nothing about the ride itself.
// Umami's own script is blocked and window.umami is a stand-in, so nothing is ever really counted.
//   node tests/bikenet-stats-check.mjs <base_url>
import { chromium } from "playwright";
import { graphReady, loadRide, RIDES } from "./bikenet-rides.mjs";

const base = process.argv[2] ?? "http://localhost:5173";
const browser = await chromium.launch();
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const open = async (before) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => check(false, `page error: ${e.message}`));
  await page.route(/umami\.is/, (r) => r.abort());
  await page.addInitScript(() => {
    window.sent = [];
    window.umami = { track: (...a) => typeof a[0] === "string" && window.sent.push(a) };
  });
  await before?.(page);
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await graphReady(page);
  return page;
};
const sent = (page) => page.evaluate(() => window.sent.map((a) => a[0].replace("BikeNet: ", "")));

async function actions() {
  const page = await open();
  await page.waitForTimeout(1500);
  check((await sent(page)).length === 0, "nothing is counted before the reader does something");
  await page.getByRole("button", { name: "About this map" }).click();
  await page.getByRole("button", { name: "About this map" }).click(); // closes it
  await page.getByRole("button", { name: "How the plan is picked" }).click();
  for (const [name, short] of [["Grow from what's there", "Grow"], ["Close the gaps", "Fix"], ["Connect the pieces", "Link"]]) {
    await page.getByRole("button", { name: `How it works: ${name}` }).click();
    await page.getByRole("button", { name: "Step 4", exact: true }).click();
    check(!(await sent(page)).includes(`finished ${short} card`), `${short}: step 4 isn't finished`);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
  await page.getByRole("radio", { name: /Close the gaps/ }).click();
  check(!(await sent(page)).some((n) => n.startsWith("used")), "previewing a plan isn't using it");
  await page.getByRole("button", { name: "Use this plan" }).click();
  await page.getByRole("button", { name: "Back to your route" }).click();
  for (const i of [0, 1]) {
    await loadRide(page, i);
    await page.waitForSelector(".bbn-split-dist");
    await page.waitForTimeout(500);
  }
  const peg = await page.locator(".bbn-peg-btn").boundingBox();
  await page.mouse.move(peg.x + peg.width / 2, peg.y + peg.height / 2);
  await page.mouse.down();
  await page.mouse.move(700, 420, { steps: 16 });
  await page.mouse.up();
  await page.locator(".bbn-photo").waitFor();
  await page.getByRole("button", { name: "About this map" }).click(); // a second time
  const got = await sent(page);
  const want = ["opened info", "opened algorithms", "opened Grow card", "finished Grow card", "opened Fix card", "finished Fix card",
    "opened Link card", "finished Link card", "used Fix plan", "plotted a ride", "used the Street View person"];
  check(got.join() === want.join(), `each action counted once, in order (${got.join(", ")})`);
  const raw = await page.evaluate(() => JSON.stringify(window.sent));
  check(await page.evaluate(() => window.sent.every((a) => a.length === 1)), "names only, no data attached");
  check(!RIDES.some((r) => raw.includes(r.a) || raw.includes(r.b)), "no places in what's sent");
  await page.close();
}

async function stay() {
  const page = await open((p) => p.clock.install());
  await page.clock.runFor(31_000);
  check((await sent(page)).join() === "stayed 30 s", `after 31 s: ${await sent(page)}`);
  await page.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
  await page.clock.runFor(120_000);
  check((await sent(page)).join() === "stayed 30 s", "time in a background tab doesn't count");
  await page.evaluate(() => Object.defineProperty(document, "hidden", { value: false, configurable: true }));
  await page.clock.runFor(400_000);
  check((await sent(page)).join() === "stayed 30 s,stayed 2 min,stayed 5 min", `then ${await sent(page)}`);
  await page.close();
}

await Promise.all([actions(), stay()]);
await browser.close();
process.exit(failed ? 1 : 0);
