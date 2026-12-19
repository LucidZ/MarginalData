// Smoke test for the WeekendStory scrollyteller (sticky LensChart, 3 charts, one sentence + one gold highlight per step,
// the counter aside's three lanes, two storm-weekend beats) and its closing weekend finder.
// Run with: BASE_URL=http://localhost:<port> node tests/i70-weekend-story-smoke.mjs
//
// At 1000px and 390px: scrolls each step's centre to the reading line and checks
// the chart state (step, season, chart, highlight and its gold layer); checks the scrub
// plays seasons forward mid-way, both zooms widen, the drift seasons flag westbound, the storm
// beats draw the real weekend (closure shaded), and the finder jumps / steps / takes a date; no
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

  // The finder: a chart with this weekend and its typical line, five day cards, shortcuts that jump,
  // previous / next a week, any date snapping to its Thursday; missing hours draw as gaps, never NaN.
  const box = page.locator(".i70s-finder");
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const range = () => box.locator(".i70s-finder-range").textContent();
  const noNaN = async () => !(await box.locator("svg path").evaluateAll((ps) => ps.some((p) => /NaN/.test(p.getAttribute("d") ?? ""))));
  // Two averages first (the default): green fill and dashed reference, gold extra cars off until
  // ticked; presets switch months and years, the gold toggles on and off, a span with no weekends says so instead of drawing.
  const key = () => box.locator(".i70s-key").textContent();
  check(
    (await box.locator("svg .i70s-bars path").count()) === 2 && (await box.locator("svg .i70s-then path").count()) === 2 && (await box.locator("svg .i70s-extra path").count()) === 0 && (await noNaN()),
    `two averages drawn, gold extra off (${await key()})`,
  );
  await box.getByLabel("Show extra cars in gold").check();
  check((await box.locator("svg .i70s-extra path").count()) === 2, "gold extra toggles on");
  await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-ski-${name}.png` });
  const presets = await box.locator(".i70s-finder-jumps button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
  check(presets.length === 3, `average presets: ${presets.join(" | ")}`);
  for (const p of presets.slice(1)) {
    await box.getByRole("button", { name: p }).click();
    await page.waitForTimeout(100);
    check((await box.locator("svg .i70s-then path").count()) === 2 && (await noNaN()), `preset ${p}: ${await key()}`);
    await box.screenshot({ path: `${OUT}/i70-weekend-story-compare-${p.replace(/\W+/g, "-").toLowerCase()}-${name}.png` });
  }
  await box.getByLabel("Show extra cars in gold").uncheck();
  check((await box.locator("svg .i70s-extra path").count()) === 0, "gold extra toggles off");
  await box.getByLabel("Months").selectOption("dec");
  await box.getByLabel("Average's years, from").selectOption("2026");
  await page.waitForTimeout(100);
  check(/No complete weekends/.test(await box.locator(".i70s-cmp-note").textContent()) && (await noNaN()), "empty span says so");
  await box.getByLabel("Average's years, from").selectOption("2005");
  check(/clock likely ran/.test(await box.locator(".i70s-cmp-note").textContent()), "drift years flagged in the note");

  await box.getByRole("button", { name: "One real weekend" }).click();
  await page.waitForTimeout(150);
  const jumps = await box.locator(".i70s-finder-jumps button").allTextContents();
  check(jumps.length >= 5, `shortcuts: ${jumps.join(" | ")}`);
  check(
    (await box.locator(".i70s-days li").count()) === 5 && (await box.locator(".i70s-key-event").count()) === 1 && (await box.locator(".i70s-event path").count()) === 2,
    `5 day cards, this weekend's gold line keyed (${await range()})`,
  );
  await box.screenshot({ path: `${OUT}/i70-weekend-story-finder-${name}.png` });
  await box.getByRole("button", { name: "MLK 2024 storm" }).click();
  const r1 = await range();
  check(/Jan 11/.test(r1) && /2024/.test(r1) && (await box.locator(".i70s-day-note", { hasText: "Likely closure" }).count()) > 0, `storm shortcut: ${r1}`);
  await box.screenshot({ path: `${OUT}/i70-weekend-story-finder-storm-${name}.png` });
  await box.getByRole("button", { name: "Next weekend" }).click();
  check(/Jan 18/.test(await range()), `next weekend: ${await range()}`);
  await box.getByLabel("Any date").fill("2019-03-03");
  await page.waitForTimeout(150);
  const r2 = await range();
  check(/Feb 28/.test(r2) && /2019/.test(r2) && (await box.locator(".i70s-day-note", { hasText: "Missing hours" }).count()) > 0 && (await noNaN()), `date snaps to its Thursday, gaps drawn: ${r2}`);
  await box.screenshot({ path: `${OUT}/i70-weekend-story-finder-gap-${name}.png` });
  for (const j of jumps) {
    await box.getByRole("button", { name: j }).click();
    await page.waitForTimeout(100);
    check((await box.locator("svg .i70s-bars path").count()) === 2 && (await box.locator("svg .i70s-event path").count()) === 2 && (await noNaN()), `shortcut ${j}: ${await range()}`);
    await box.screenshot({ path: `${OUT}/i70-weekend-story-finder-${j.replace(/\W+/g, "-").toLowerCase()}-${name}.png` });
  }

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
