// Smoke test for the WeekendStory scrollyteller (sticky LensChart, 3 charts, one sentence + one gold highlight per step,
// the counter aside's three lanes, two storm-weekend beats) and its closing months x years explorer.
// Run with: BASE_URL=http://localhost:<port> node tests/i70-weekend-story-smoke.mjs
//
// At 1000px and 390px: scrolls each step's centre to the reading line and checks
// the chart state (step, season, chart, highlight and its gold layer); checks the scrub
// plays seasons forward mid-way, both zooms widen, the drift seasons flag westbound, the storm
// beats draw the real weekend (closure shaded), and the explorer's filters, pin and gold week set each layer; no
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

  // The closing explorer: a months x years crossfilter of Wed–Tue weeks. Opens on the story's comparison
  // (green Jan–Mar 2024–26, dashed Jan–Mar 1996–98, no gold); months move only by their window,
  // stretching it sets how many, a drag across years sets a range, Pin freezes the green as the dashed line
  // (outlined dashed on the bars), and gold is any real week with a card a day; gaps never draw NaN.
  const box = page.locator(".i70s-finder");
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const [monthCard, yearCard] = [box.locator(".i70s-xf-card").nth(0), box.locator(".i70s-xf-card").nth(1)];
  const key = () => box.locator(".i70s-xf-key").innerText();
  const green = () => box.locator(".i70s-key-now").innerText();
  const dashed = async () => ((await box.locator(".i70s-key-then").count()) ? box.locator(".i70s-key-then").innerText() : "");
  const range = () => box.locator(".i70s-xf-key-gold").innerText();
  const noNaN = async () => !(await box.locator("svg path").evaluateAll((ps) => ps.some((p) => /NaN/.test(p.getAttribute("d") ?? ""))));
  const layers = async () => [".i70s-bars path", ".i70s-then path", ".i70s-event path"].map(async (sel) => box.locator(`svg ${sel}`).count());
  const counts = async () => (await Promise.all(await layers())).join("/");
  const onBars = (card) => card.locator(".i70s-xf-bar.is-on").count();
  const pinBars = (card) => card.locator(".i70s-xf-pin").count();
  const note = () => box.locator(".i70s-cmp-note").textContent();
  // The centre of bar k in a card's svg (bars are evenly spaced from the left margin).
  const barAt = async (card, k, n) => {
    const r = await card.locator("svg").boundingBox();
    return { x: r.x + 36 + ((r.width - 44) * (k + 0.5)) / n, y: r.y + r.height - 24 };
  };
  const tap = async (card, k, n) => {
    const p = await barAt(card, k, n);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(80);
  };
  // Jan–Mar has weeks in every year, 1996–2026, so every year bar is drawn.
  const nYears = await yearCard.locator(".i70s-xf-bar").count();

  check(
    (await counts()) === "2/2/0" && (await noNaN()) && /^Jan–Mar, 2024–26 · \d+ weeks$/.test(await green()) && /^Jan–Mar, 1996–98 · \d+ weeks$/.test(await dashed()),
    `opens on the story's comparison: ${(await key()).replace(/\n/g, " | ")}`,
  );
  check((await onBars(monthCard)) === 3 && (await pinBars(monthCard)) === 3 && (await onBars(yearCard)) === 3 && (await pinBars(yearCard)) === 3, "bars: 3 months + 3 years green, dashed outlines on the pinned ones");
  await box.screenshot({ path: `${OUT}/i70-weekend-story-explorer-${name}.png` });

  // Months are window-only: taps and drags outside the window, and taps inside it, change nothing.
  await tap(monthCard, 7, 12);
  await tap(monthCard, 1, 12);
  check(/^Jan–Mar, 2024–26/.test(await green()) && (await onBars(monthCard)) === 3, `month taps change nothing (${await green()})`);
  {
    const [a, b] = [await barAt(monthCard, 6, 12), await barAt(monthCard, 9, 12)];
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(80);
  }
  check(/^Jan–Mar, 2024–26/.test(await green()), `a drag outside the months window changes nothing (${await green()})`);
  // Stretch the months window's right edge out to December (all year), then back to March.
  {
    const r = await monthCard.locator("svg").boundingBox();
    const edge = (k) => ({ x: r.x + 36 + ((r.width - 44) * k) / 12, y: r.y + r.height - 60 });
    const stretch = async (from, to) => {
      await page.mouse.move(edge(from).x, edge(from).y);
      await page.mouse.down();
      await page.mouse.move(edge(to).x, edge(to).y, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(80);
    };
    await stretch(3, 12);
    check(/^All year, 2024–26/.test(await green()) && (await onBars(monthCard)) === 12, `stretch months to all year (${await green()})`);
    await stretch(12, 3);
    check(/^Jan–Mar, 2024–26/.test(await green()) && (await onBars(monthCard)) === 3, `and back to Jan–Mar (${await green()})`);
  }
  check((await monthCard.locator("button").count()) === 0, "no month presets");

  // Drag across the years 2004 → 2008 (one press, moves, one release).
  const [p0, p1] = [await barAt(yearCard, 2004 - 1996, nYears), await barAt(yearCard, 2008 - 1996, nYears)];
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move((p0.x + p1.x) / 2, p0.y, { steps: 4 });
  await page.mouse.move(p1.x, p1.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  check(/^Jan–Mar, 2004–08/.test(await green()) && (await onBars(yearCard)) === 5, `year drag sets a range (${await green()})`);
  check(/clock likely ran/.test(await note()), "drift years flagged in the note");

  // The selection is a shaded window: drag inside it to slide it, drag an edge to stretch it; the months
  // window wraps round the calendar; arrow keys slide it a bar at a time.
  const dragBy = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 4 });
    await page.mouse.move(to.x, from.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(100);
  };
  const edgeAt = async (card, k, n) => {
    const r = await card.locator("svg").boundingBox();
    return { x: r.x + 36 + ((r.width - 44) * k) / n, y: r.y + r.height - 60 };
  };
  check((await yearCard.locator(".i70s-xf-win").count()) === 1 && (await yearCard.locator(".i70s-xf-handles rect").count()) === 2, "year window shaded with two edge handles");
  await dragBy(await barAt(yearCard, 2006 - 1996, nYears), await barAt(yearCard, 2010 - 1996, nYears));
  check(/^Jan–Mar, 2008–12/.test(await green()) && (await onBars(yearCard)) === 5, `drag inside the window slides it (${await green()})`);
  await dragBy(await edgeAt(yearCard, 2013 - 1996, nYears), await edgeAt(yearCard, 2015 - 1996, nYears));
  check(/^Jan–Mar, 2008–14/.test(await green()), `drag the right edge stretches it (${await green()})`);
  await dragBy(await edgeAt(yearCard, 2008 - 1996, nYears), await edgeAt(yearCard, 2030 - 1996, nYears));
  check(/^Jan–Mar, 2014 ·/.test(await green()), `the left edge can't cross the right (${await green()})`);
  await dragBy(await barAt(yearCard, 2014 - 1996, nYears), await barAt(yearCard, 2040 - 1996, nYears));
  check(/^Jan–Mar, 2026 ·/.test(await green()), `a slide stops at the last year (${await green()})`);
  await dragBy(await barAt(monthCard, 1, 12), await barAt(monthCard, 3, 12));
  check(/^Mar–May, 2026/.test(await green()), `months window slides (${await green()})`);
  await dragBy(await barAt(monthCard, 3, 12), await barAt(monthCard, 0, 12));
  check(/^Dec–Feb, 2026/.test(await green()) && (await monthCard.locator(".i70s-xf-win").count()) === 2, `months window wraps round the calendar (${await green()})`);
  await monthCard.locator("svg").focus();
  await page.keyboard.press("ArrowRight");
  check(/^Jan–Mar, 2026/.test(await green()), `arrow key slides it a month (${await green()})`);
  await yearCard.locator("svg").focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  check(/^Jan–Mar, 2025 ·/.test(await green()), `arrow keys on the years (${await green()})`);
  await tap(yearCard, 2019 - 1996, nYears);
  check(/^Jan–Mar, 2019 ·/.test(await green()) && (await onBars(yearCard)) === 1, `year tap picks one year (${await green()})`);

  await box.getByRole("button", { name: "Pin green as dashed" }).click();
  check(/^Jan–Mar, 2019 ·/.test(await dashed()) && (await box.getByRole("button", { name: "Pin green as dashed" }).isDisabled()) && (await pinBars(yearCard)) === 1, `pin: dashed = green (${await dashed()})`);
  await tap(yearCard, 2025 - 1996, nYears);
  check((await counts()) === "2/2/0" && /^Jan–Mar, 2025/.test(await green()) && /^Jan–Mar, 2019/.test(await dashed()), `pinned 2019 against 2025: ${(await key()).replace(/\n/g, " | ")}`);
  await box.getByRole("button", { name: "Clear dashed" }).click();
  check((await counts()) === "2/0/0" && (await pinBars(monthCard)) === 0 && (await dashed()) === "", "clear dashed: no dashed line or outlines");
  await box.getByRole("button", { name: "Pin green as dashed" }).click();

  const gold = box.getByLabel("Real week");
  await gold.selectOption({ label: "MLK 2024 storm" });
  await page.waitForTimeout(150);
  check(
    /Wed, Jan 10 – Tue, Jan 16, 2024/.test(await range()) && (await counts()) === "2/2/2" && (await box.locator(".i70s-days li").count()) === 7 && (await box.locator(".i70s-day-note", { hasText: name === "desktop" ? "Likely closure" : "Closed?" }).count()) > 0 && (await noNaN()),
    `storm week in gold with 7 day cards, filters untouched (${await range()})`,
  );
  check(/^Jan–Mar, 2025/.test(await green()), "gold leaves the green alone");
  await box.screenshot({ path: `${OUT}/i70-weekend-story-explorer-storm-${name}.png` });
  await box.getByRole("button", { name: "Next week" }).click();
  check(/Jan 17/.test(await range()), `next week (${await range()})`);
  await box.getByLabel("Any date").fill("2019-03-03");
  await page.waitForTimeout(150);
  check(/Wed, Feb 27 – Tue, Mar 5, 2019/.test(await range()) && (await box.locator(".i70s-day-note", { hasText: name === "desktop" ? "Missing hours" : "Gaps" }).count()) > 0 && (await noNaN()), `date snaps to its Wednesday, gaps drawn (${await range()})`);
  await box.screenshot({ path: `${OUT}/i70-weekend-story-explorer-gap-${name}.png` });
  const jumps = (await gold.locator("option").allTextContents()).filter((t) => !/^(no real week|a week you pick|Week of)/.test(t));
  check(jumps.length >= 5, `week menu: ${jumps.join(" | ")}`);
  for (const j of jumps) {
    await gold.selectOption({ label: j });
    await page.waitForTimeout(100);
    check((await counts()) === "2/2/2" && (await noNaN()), `${j}: ${await range()}`);
  }
  await gold.selectOption("none");
  check((await counts()) === "2/2/0" && (await box.locator(".i70s-xf-nav").count()) === 0 && (await box.locator(".i70s-days li").count()) === 0, "no real week: gold, date row and cards gone");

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
