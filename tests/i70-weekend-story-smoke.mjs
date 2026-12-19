// Smoke test for the WeekendStory scrollyteller (sticky LensChart, 3 charts, one sentence + one gold highlight per step,
// the counter aside's three lanes, two storm-weekend beats) and its closing weekend finder.
// Run with: BASE_URL=http://localhost:<port> node tests/i70-weekend-story-smoke.mjs
//
// At 1000px and 390px: scrolls each step's centre to the reading line and checks
// the chart state (step, season, chart, highlight and its gold layer); checks the scrub
// plays seasons forward mid-way, both zooms widen, the drift seasons flag westbound, the storm
// beats draw the real weekend (closure shaded), and the comparison sentence sets each layer; no
// horizontal scroll, no console errors. Screenshots each step.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:5173";
const OUT = "tests/screenshots";
mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (ok, msg) => {
  console.log(`  ${ok ? "OK  " : "FAIL"} ${msg}`);
  if (!ok) failures.push(msg);
};

// Expected chart state when each step is centred: [season, chart, highlight, shaded windows, layers].
// Seasons are pooled three winters at a time, keyed by the middle one: F = 1996–98, L = 2024–26.
const F = 1997;
const L = 2025;
const EXPECT = [
  [F, "sat", "", 0, []],
  [F, "sat", "peak", 0, ["peak"]],
  [F, "sat", "", 0, []],
  [L, "sat", "", 0, []],
  [L, "sat", "gap", 0, ["gap"]],
  [L, "sat", "gap", 0, ["gap"]],
  [L, "sat", "gap", 0, ["gap"]],
  [L, "friSun", "", 0, []],
  [L, "friSun", "peak", 0, ["peak"]],
  [L, "friSun", "peak", 0, ["peak"]],
  [L, "week", "gap", 0, ["gap"]],
  [L, "thuMon", "", 0, []],
  // The counter aside: three lanes on a canvas instead of the chart, then back to the chart before the picks.
  [L, "thuMon", "", 0, [], "count"],
  [L, "thuMon", "", 0, [], "tally"],
  [L, "thuMon", "", 0, [], "time"],
  [L, "thuMon", "", 0, []],
  // Day-off beats (ordinary average, holidays left out): Thursday laid over Friday, then Monday over Sunday,
  // dashed, gold = the busy day's extra cars.
  [L, "thuMon", "diff", 0, ["diff", "diffRef"]],
  [L, "thuMon", "diff", 0, ["diff", "diffRef"]],
  // Holiday beat: the fill = the average holiday weekend (season key 0), the ordinary weekend the dashed
  // reference, gold = holiday Monday's extra cars over an ordinary Monday (same day, no laid-over line).
  [0, "thuMon", "diff", 0, ["diff"]],
  // Storm beats: the fill still the holiday average, no reference, the storm weekend's gold line, shaded hours.
  [0, "thuMon", "", 0, ["event"]],
  [0, "thuMon", "window", 1, ["event"]],
  [0, "thuTue", "window", 1, ["event"]],
];
// The scrub runs from this step to the next.
const SCRUB = 2;
// The zooms (Saturday out to Fri–Sun, Fri–Sun out to Wed–Tue, back in to Thu–Mon,
// the storm's Thu–Mon out to Thu–Tue)
// run from these steps to the next; zooming in is drawn on the wider chart.
const ZOOMS = [6, 9, 10, 20];
const ZOOM_IN = [10];
// The gold layer each highlight draws.
const LAYER = {
  peak: ".i70s-peak-bar:not(.i70s-pick *)",
  gap: ".i70s-gap path",
  pick: ".i70s-pick rect",
  then: ".i70s-pick .is-then",
  event: ".i70s-event path",
  diff: ".i70s-diff path",
  diffRef: ".i70s-diff-ref",
};
// The fill morphs into the holiday average on the way into the holiday beat; the storm line draws in on the
// way into the first storm beat.
const HOLIDAY_IN = 17;
const STORM_IN = 18;
// Steps with the dashed reference: today against 1996–98 up to the day-off beats, then the holiday beat's
// ordinary weekend.
const PINNED = (k) => (k >= 3 && k < 11) || k === 18;

const browser = await chromium.launch();
for (const [name, viewport] of [
  ["desktop", { width: 1000, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
]) {
  console.log(name);
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto(`${BASE}/2026/I70Widgets/WeekendStory`);
  await page.waitForSelector(".i70s-layer.is-on svg path");
  const state = () =>
    page.locator(".i70s-state").evaluate((el) => ({ ...el.dataset }));

  // Scroll so a point at `frac` between step k's centre and step k+1's sits on the reading line.
  const scrollTo = (k, frac = 0) =>
    page.evaluate(
      ([k, frac]) => {
        const steps = [...document.querySelectorAll(".i70s-step")];
        const c = (el) => {
          const r = el.getBoundingClientRect();
          return r.top + window.scrollY + r.height / 2;
        };
        const target = c(steps[k]) + (k + 1 < steps.length ? (c(steps[k + 1]) - c(steps[k])) * frac : 0);
        const phone = window.matchMedia("(max-width: 720px)").matches;
        const pane = document.querySelector(".i70s-viz");
        const covered = phone ? pane.getBoundingClientRect().height : 0;
        const line = covered + (window.innerHeight - covered) / 2;
        window.scrollTo(0, target - line);
      },
      [k, frac],
    );

  for (let k = 0; k < EXPECT.length; k++) {
    await scrollTo(k);
    await page.waitForTimeout(550);
    const s = await state();
    const [season, chart, hl, windows, want, lanes = ""] = EXPECT[k];
    // The aside's canvas is drawn (some non-blank pixels) and the chart is gone.
    const canvasOk = lanes
      ? await page.locator(".i70s-layer.is-on canvas").evaluate((c) => {
          const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
          return false;
        })
      : (await page.locator(".i70s-layer.is-on canvas").count()) === 0;
    const layers = {};
    for (const [l, sel] of Object.entries(LAYER)) layers[l] = await page.locator(`.i70s-layer.is-on svg ${sel}`).count();
    const layersOk = Object.entries(layers).every(([l, n]) => (n > 0) === want.includes(l));
    const win = await page.locator(".i70s-layer.is-on svg .i70s-window").count();
    const pinOk = PINNED(k) === (s.pin !== "");
    check(
      Number(s.step) === k && Number(s.season) === season && s.chart === chart && s.hl === hl && layersOk && win === windows && pinOk && s.lanes === lanes && canvasOk,
      `step ${k}: step=${s.step} season=${s.season} chart=${s.chart} hl=${s.hl} layers=${JSON.stringify(layers)} windows=${win} pin=${s.pin} lanes=${s.lanes} canvas=${canvasOk}`,
    );
    await page.screenshot({ path: `${OUT}/i70-weekend-story-${k}-${name}.png` });
  }

  await scrollTo(SCRUB, 0.5);
  await page.waitForTimeout(250);
  const mid = await state();
  check(Number(mid.season) > F && Number(mid.season) < L, `scrub mid-way plays forward (season ${mid.season})`);
  await page.screenshot({ path: `${OUT}/i70-weekend-story-scrub-${name}.png` });

  // Mid-zoom: the next chart drawn, partly widened, no highlight; screenshots along the way.
  for (const k of ZOOMS)
    for (const f of [0.35, 0.5, 0.65]) {
      await scrollTo(k, f);
      await page.waitForTimeout(250);
      const z = await state();
      const t = Number(z.zoom);
      const want = ZOOM_IN.includes(k) ? EXPECT[k][1] : EXPECT[k + 1][1];
      check(z.chart === want && t > 0 && t < 1 && z.hl === "", `zoom ${k} at ${f}: chart=${z.chart} t=${z.zoom} hl=${z.hl}`);
      await page.screenshot({ path: `${OUT}/i70-weekend-story-zoom-${k}-${Math.round(f * 10)}-${name}.png` });
    }

  // Holiday morph eases the fill to the holiday average (no storm line yet); the next gap draws the storm
  // line in. The storm is the story's last beat.
  for (const [k, f, test, label] of [
    [HOLIDAY_IN, 0.5, ([b, r]) => b > 0 && b < 1 && r === 0, "into holiday, easing the fill"],
    [STORM_IN, 0.5, ([b, r]) => b === 1 && r > 0 && r < 1, "into storm, drawing the line"],
  ]) {
    await scrollTo(k, f);
    await page.waitForTimeout(250);
    const s = await state();
    const br = s.storm.split("/").map(Number);
    check(s.storm !== "" && test(br) && s.hl === "", `storm morph ${label} at ${k}+${f}: ${s.storm} hl=${s.hl}`);
    await page.screenshot({ path: `${OUT}/i70-weekend-story-storm-morph-${k}-${Math.round(f * 10)}-${name}.png` });
  }

  // While a step's text is still being read (past centre, before the gap), nothing has started moving.
  for (const k of [SCRUB, ...ZOOMS]) {
    await scrollTo(k, 0.2);
    await page.waitForTimeout(250);
    const s = await state();
    const [season, chart, hl] = EXPECT[k];
    check(
      Number(s.step) === k && Number(s.season) === season && s.chart === chart && s.hl === hl && s.zoom === "",
      `step ${k} at 0.2 still holds: season=${s.season} chart=${s.chart} hl=${s.hl} zoom=${s.zoom}`,
    );
  }

  // Somewhere in the scrub the drift seasons flag westbound's clock.
  let sawDrift = false;
  for (let f = 0.3; f < 0.7 && !sawDrift; f += 0.02) {
    await scrollTo(SCRUB, f);
    await page.waitForTimeout(80);
    const s = await state();
    if (Number(s.season) >= 2006 && Number(s.season) <= 2010)
      sawDrift = await page.locator(".i70s-layer.is-on svg text", { hasText: "clock likely ran" }).count() > 0;
  }
  check(sawDrift, "drift seasons show the clock note during the scrub");

  // The comparison: one sentence whose blanks set the layers. Opens on the story's comparison (green
  // ski-season 2024–26, dashed 1996–98, no gold); day tabs; another kind of weekend as the dashed one
  // (the holiday beat); a real weekend from the menu sets the green to its kind and years, keeps the
  // dashed one unless it would repeat the green, and brings previous / next / any date and a card per
  // day on the chart (seven on Wed–Tue); missing hours draw as gaps, never NaN.
  const box = page.locator(".i70s-finder");
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const range = () => box.locator(".i70s-finder-range").textContent();
  // The sentence as read: each blank's chosen option in place of its menu.
  const sentence = () =>
    box.locator(".i70s-mad").evaluate((el) =>
      [...el.childNodes].map((n) => (n instanceof HTMLElement && n.querySelector("select") ? `[${n.querySelector("select").selectedOptions[0]?.text}]` : n.textContent)).join(""),
    );
  const noNaN = async () => !(await box.locator("svg path").evaluateAll((ps) => ps.some((p) => /NaN/.test(p.getAttribute("d") ?? ""))));
  const layers = async () =>
    [".i70s-bars path", ".i70s-then path", ".i70s-event path"].map(async (sel) => box.locator(`svg ${sel}`).count());
  const counts = async () => (await Promise.all(await layers())).join("/");
  const value = (label) => box.getByLabel(label, { exact: true }).inputValue();
  check((await counts()) === "2/2/0" && (await noNaN()), `opens on the story's comparison: ${await sentence()}`);
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-${name}.png` });
  for (const tab of ["Saturday", "Fri–Sun", "Wed–Tue", "Thu–Mon"]) {
    await box.getByRole("button", { name: tab, exact: true }).click();
    await page.waitForTimeout(100);
    check((await counts()) === "2/2/0" && (await noNaN()), `${tab} tab draws both averages`);
  }
  await box.getByLabel("Kind of weekend").selectOption("skiHol");
  await box.getByLabel("Compared with").selectOption("s:ski");
  await page.waitForTimeout(100);
  check((await counts()) === "2/2/0" && (await noNaN()), `holiday beat: ${await sentence()}`);
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-holiday-${name}.png` });
  await box.getByLabel("Years").selectOption("2005");
  check(/clock likely ran/.test(await box.locator(".i70s-cmp-note").textContent()), "drift years flagged in the note");

  await box.getByLabel("Real weekend").selectOption({ label: "the MLK 2024 storm" });
  await page.waitForTimeout(150);
  const r1 = await range();
  check(
    /Jan 11/.test(r1) && /2024/.test(r1) && (await value("Kind of weekend")) === "skiHol" && (await value("Years")) === "2023" && (await value("Compared with")) === "s:ski",
    `storm sets the green to MLK & Presidents' 2023–25, keeps the dashed: ${await sentence()}`,
  );
  check(
    (await counts()) === "2/2/2" && (await box.locator(".i70s-days li").count()) === 5 && (await box.locator(".i70s-day-note", { hasText: "Likely closure" }).count()) > 0,
    `storm drawn in gold with 5 day cards (${r1})`,
  );
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-storm-${name}.png` });
  await box.getByRole("button", { name: "Saturday", exact: true }).click();
  check((await box.locator(".i70s-days li").count()) === 1 && (await counts()) === "2/2/2", "Saturday tab: one day card");
  await box.getByRole("button", { name: "Wed–Tue", exact: true }).click();
  await page.waitForTimeout(100);
  check(
    (await box.locator(".i70s-days li").count()) === 7 && (await counts()) === "2/2/2" && /Wed, Jan 10 – Tue, Jan 16, 2024/.test(await range()) && (await noNaN()),
    `Wed–Tue tab: seven day cards, the Wednesday before to the Tuesday after (${await range()})`,
  );
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-storm-week-${name}.png` });
  await box.getByRole("button", { name: "Thu–Mon", exact: true }).click();
  await box.getByRole("button", { name: "Next weekend" }).click();
  check(/Jan 18/.test(await range()) && (await value("Kind of weekend")) === "skiHol", `next weekend keeps the green: ${await range()}`);
  await box.getByLabel("Any date").fill("2019-03-03");
  await page.waitForTimeout(150);
  const r2 = await range();
  check(
    /Feb 28/.test(r2) && /2019/.test(r2) && (await value("Kind of weekend")) === "ski" && (await value("Compared with")) === "none" && (await box.locator(".i70s-day-note", { hasText: "Missing hours" }).count()) > 0 && (await noNaN()),
    `date snaps to its Thursday, green follows (dashed would repeat it, so dropped), gaps drawn: ${r2}`,
  );
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-gap-${name}.png` });
  const jumps = await box.getByLabel("Real weekend").locator("option").allTextContents();
  check(jumps.length >= 7, `weekend menu: ${jumps.join(" | ")}`);
  for (const j of jumps.filter((t) => t.startsWith("the ") || /\d{4}$/.test(t)).filter((t) => !t.startsWith("the weekend of"))) {
    await box.getByLabel("Real weekend").selectOption({ label: j });
    await page.waitForTimeout(100);
    check((await counts()) === "2/0/2" && (await noNaN()), `${j}: ${await range()}`);
    await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-${j.replace(/\W+/g, "-").toLowerCase()}-${name}.png` });
  }
  await box.getByLabel("Compared with").selectOption("y:1996");
  await box.getByLabel("Real weekend").selectOption({ label: "the busiest on record (2017)" });
  await page.waitForTimeout(100);
  check((await counts()) === "2/2/2" && (await value("Compared with")) === "y:1996", `weekend keeps other years dashed: ${await sentence()}`);
  await box.getByLabel("Real weekend").selectOption("none");
  check((await counts()) === "2/2/0" && (await box.locator(".i70s-finder-nav").count()) === 0, "no real weekend: gold, date row and cards gone, dashed stays");

  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(sw <= 0, `no horizontal scroll (${sw}px)`);
  check(errors.length === 0, `console errors: ${errors.join(" | ") || "none"}`);
  await page.close();
}
await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nall passed");
