// Per-route "pose" recipes for scripts/capture-og.mjs.
//
// Keyed by route.path. `clip` is the CSS selector capture-og screenshots;
// `pose` is an optional async(page) that puts the page into a good state
// first — scroll to a beat, set a filter, wait for a transition — before
// the clip happens. A cold goto()+screenshot() gives empty initial states
// (MarginalTax at scroll 0 is a lone $0 bar; VoterAffiliation at step 0 is
// bare axes) so most entries here exist to get past that, not to do
// anything fancy.
//
// Routes with no entry get a generated title-only card instead of a real
// capture — see capture-og.mjs. Add an entry here and re-run
// `npm run og -- --force <path>` to backfill a real capture later.

async function scrollFraction(page, fraction) {
  await page.evaluate((f) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.max(0, max * f));
  }, fraction);
  // Let the scroll-driven React state (and any CSS transition it triggers)
  // settle before the screenshot.
  await page.waitForTimeout(400);
}

// BoulderBikeNet: a ride with its B end dragged in a loop around A, on the page's default map (no zooming, so the
// same spots land in the same place every run). Needs a dev server: it reads the map through window.__bbn.
// scripts/capture-bikenet.mjs records the loop; the OG still is its first frame.
const BIKENET_A = [40.0168, -105.262];
export const BIKENET_LOOP = [ // B's way round, [lat, lng]; it starts and ends on the first
  [40.0255, -105.286], [40.0357, -105.276], [40.0352, -105.255], [40.027, -105.238], [40.0165, -105.2225], [40.0035, -105.233], [40.0035, -105.258], [40.0125, -105.287],
];

export const bikenetAt = (page, ll) => page.evaluate((p) => window.__bbn.px(p), ll);

/** Plot the ride. `card`: the map alone, close up; otherwise the page as readers see it. */
export async function bikenetSetup(page, { card }) {
  await page.waitForFunction(() => window.__bbn?.ready, null, { timeout: 20000 });
  await page.waitForTimeout(3500); // the plan grows in on load
  await page.addStyleTag({
    content: `.leaflet-control-container, .bbn-peg ${card ? ", .bbn-maplegend, .bbn-panel" : ""} { visibility: hidden !important; }
      #hand { position: fixed; z-index: 99999; width: 26px; height: 26px; margin: 4px 0 0 3px; pointer-events: none; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }`,
  });
  for (const ll of [BIKENET_A, BIKENET_LOOP[0]]) {
    await page.mouse.click(...(await bikenetAt(page, ll)));
    await page.waitForTimeout(500);
  }
  // Screenshots leave the mouse pointer out, so draw one that follows it
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.id = "hand";
    d.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 2.5v16.2l4.2-4 2.7 6.3 2.9-1.2-2.7-6.2h6z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.append(d);
    window.addEventListener("mousemove", (e) => { d.style.left = `${e.clientX}px`; d.style.top = `${e.clientY}px`; }, true);
  });
  await page.mouse.move(...(await bikenetAt(page, BIKENET_LOOP[0])));
  await page.mouse.down();
  await page.waitForTimeout(700);
}

/** The card's crop: 1200:630 around the loop. */
export async function bikenetClip(page) {
  const [x, y] = await bikenetAt(page, [40.0165, -105.2555]);
  const width = 660, height = (width * 630) / 1200;
  return { x: x - width / 2, y: y - height / 2, width, height };
}

export const RECIPES = {
  "/2026/BoulderBikeNet": {
    // Run against a dev server: PREVIEW_URL=http://localhost:<port> npm run og -- --only=/2026/BoulderBikeNet
    // The first frame of the homepage hover video (scripts/capture-bikenet.mjs --card), so the two line up.
    viewport: { width: 1280, height: 850 },
    deviceScaleFactor: 2,
    pose: (page) => bikenetSetup(page, { card: true }),
    clip: bikenetClip,
  },

  "/2026/UsualSuspects": {
    // Chart only, no root banner. Including the banner made the clip taller
    // (ar 1.72 vs the card's 1.90), and object-fit:cover then trimmed the
    // height difference straight off the top - decapitating the actor's name
    // and leaving a half-cropped "256 costars across this pool". The frame on
    // its own measures ~1.94, so it lands on the card essentially uncropped,
    // and the column labels ("1 film together", "2 films together", ...)
    // carry the meaning that the banner would have.
    clip: ".tus-graph-frame",

    // Tuned so the capture is already card-shaped. The frame is always
    // viewport-width with the chart scrolling inside it, so the clip's aspect
    // ratio is set by the viewport, not by which actor is shown. At the
    // 1400x900 default it's 2.55, and cover then eats ~22% off each side -
    // precisely the col-1 pile and the far-right column, i.e. the whole point
    // of the chart.
    //
    // Careful re-tuning: chart width grows with viewport *height* (a taller
    // budget lets sizeForBucket use bigger avatars, which packs wider), so
    // raising height to fix the ratio eventually overflows the frame and
    // silently crops the right-hand columns instead. Both constraints have to
    // hold at once.
    viewport: { width: 1300, height: 1100 },

    pose: async (page) => {
      // Picks the cover actor by NAME, not by `?actor=<id>`. Actor ids are
      // positional in the generated pool (sorted by degree), so they are not
      // stable across regenerations - a regen on 2026-09-09 moved id 98 from
      // Ethan Hawke to Adam Sandler, which silently captured the wrong actor
      // before this was switched to a name lookup. A name survives that.
      //
      // De Niro is the best-carding shape in the pool: 247 / 42 / 14 / 2 / 2
      // is a clean descending staircase that fills the frame, which is exactly
      // the claim the page makes. Wide-tail actors look better in principle
      // (Christopher Lee reaches 18 films with Peter Cushing) but card badly -
      // columns grow upward off a bottom baseline, so a lone far-right node
      // sits at the bottom of the frame, under the card's gradient band, with
      // a screenful of empty columns leading to it.
      await page.waitForLoadState("networkidle"); // full pool, not the bundled slice
      await page.fill(".tus-search-input", "Robert De Niro");
      await page.locator('.tus-search-results button', { hasText: /^Robert De Niro$/ }).first().click();
      await page.waitForSelector(".tus-node");
      // Avatars hotlink TMDB (see graph.ts) and render as SVG <image>, which
      // paints *nothing* until its href resolves - so a half-loaded chart
      // isn't visibly half-loaded, it's a column with a "42" label and three
      // faces under it. networkidle alone was not enough here (it fired while
      // columns 2 and 3 were still empty), so this explicitly waits for every
      // avatar URL to settle: re-requesting them as Image() objects resolves
      // instantly from cache for the ones already in, and blocks on the rest.
      // Layout itself needs no wait - the force simulation runs 220 ticks
      // synchronously during render (beeswarm.ts), so positions are final.
      await page.waitForLoadState("networkidle");
      await page.evaluate(async () => {
        const hrefs = [...document.querySelectorAll(".tus-node image")]
          .map((el) => el.getAttribute("href"))
          .filter(Boolean);
        await Promise.all(
          hrefs.map(
            (src) =>
              new Promise((resolve) => {
                const img = new Image();
                img.onload = img.onerror = () => resolve();
                img.src = src;
              })
          )
        );
      });
      await page.waitForTimeout(500);
    },
  },

  "/2026/PassingCompass": {
    // The svg only, not .pc-chart-area — that also includes the legend
    // row, which just eats into the card's bottom gradient band.
    clip: ".pc-chart-area svg",
    // Default state (Argentina, compass mode, all players) is already the
    // most legible view of this chart — nothing to pose, just wait for the
    // match data fetch (handled generically in capture-og.mjs).
  },

  "/2026/PossessionShape": {
    clip: ".ps-pitch-wrap",
    // Default state (Argentina in possession) is fine as-is. Already a
    // landscape pitch, so no need to drop down to the inner svg.
  },

  "/2026/PassingTriangleMatchingGame": {
    // The jersey strip (".ptmg-strip") is a position:fixed sibling, not a
    // descendant of the pitch board, and is translateY(100%)-hidden until
    // a slot is active — so this needs a click first and a clip that spans
    // both elements, not a single-selector screenshot.
    clip: async (page) => {
      const board = await page.locator(".ptmg-board").boundingBox();
      const strip = await page.locator(".ptmg-strip").boundingBox();
      const left = Math.min(board.x, strip.x);
      const top = Math.min(board.y, strip.y);
      const right = Math.max(board.x + board.width, strip.x + strip.width);
      const bottom = Math.max(board.y + board.height, strip.y + strip.height);
      return { x: left, y: top, width: right - left, height: bottom - top };
    },
    pose: async (page) => {
      // Tap the first pitch slot to reveal the jersey strip — an empty
      // board of "?" placeholders (the true default state) reads as
      // broken, not as an invitation to play.
      const hit = page
        .locator('.ptmg-pitch-wrap-single svg circle[fill="transparent"]')
        .first();
      await hit.click({ force: true });
      await page.waitForSelector(".ptmg-strip.visible", { state: "visible" });
      await page.waitForTimeout(300);
    },
  },

  "/2026/MarginalTax": {
    // The sticky wrapper (.scrolly-viz) is height:100vh with the chart
    // centered inside it — mostly empty space. The svg itself has a fixed
    // 520x400 viewBox, a much saner card crop.
    clip: ".scrolly-viz svg",
    // Scroll well past the $0/empty starting frame into a mid-bracket
    // state where the chart actually has something to show.
    pose: (page) => scrollFraction(page, 0.45),
  },

  "/2026/VoterAffiliation": {
    // Same reasoning as MarginalTax: the sticky wrapper is 100vh with the
    // chart vertically centered, so clip the svg directly.
    clip: ".va-chart-wrap svg",
    // Scroll into the story steps, past the bare-axes opening state.
    pose: (page) => scrollFraction(page, 0.35),
  },

  "/2026/SkiWeekends": {
    // The chart only (key + LensChart), not the step cards beside it.
    clip: ".i70s-viz",
    deviceScaleFactor: 2,
    // Step 5: today's Saturday filled against the 1996 pin, the westbound
    // morning peak flattened into an all-day plateau. Center the step like
    // the smoke test does, then wait out the scrub and morph.
    pose: async (page) => {
      await page.waitForSelector(".i70s-step");
      await page.evaluate(() => {
        const r = document.querySelectorAll(".i70s-step")[4].getBoundingClientRect();
        window.scrollBy(0, r.top + r.height / 2 - window.innerHeight / 2);
      });
      await page.waitForTimeout(2500);
    },
  },

  "/2026/ShapeOfTheElectorate": {
    // The plot svg only, not .pb-surface: the whole surface (legend + plot
    // + the big percent readout) is portrait, and object-fit:cover would
    // keep just its middle band. The plot alone is close to landscape.
    clip: ".voa-beat .pb-plot-wrap svg",
    deviceScaleFactor: 2,
    // Beat 1's fourth step: the age chart with the gold shortfall stacked
    // on the green votes, the story's signature frame. Step cards are
    // scroll-driven, so center the step in the viewport like the tests do,
    // then wait out the bars' transition.
    pose: async (page) => {
      await page.evaluate(() => {
        const r = document.querySelectorAll(".voa-beat .voa-step")[3].getBoundingClientRect();
        window.scrollBy(0, r.top + r.height / 2 - window.innerHeight / 2);
      });
      await page.waitForTimeout(1800);
    },
  },

  "/2025/SpaceTraveler": {
    // Only one <canvas> on the page — the starfield/trajectory view.
    clip: "canvas",
    pose: async (page) => {
      // Default trajectory (Earth -> Mars, 1g, computed on mount) starts
      // the ship flush against Earth with a zero-length trail — not much
      // of a picture. Click into the timeline slider's track instead of
      // .fill() (Playwright refuses to fill range inputs) so the ship is
      // mid-flight, green (accelerating), with a visible trail against the
      // dashed trajectory line.
      const slider = page.locator("#timeline");
      const box = await slider.boundingBox();
      await slider.click({ position: { x: box.width * 0.38, y: box.height / 2 } });
      await page.waitForTimeout(300);
    },
  },

  "/2025/HowMany13ers": {
    // Tried spanning the histogram + map together (like the matching
    // game's board+strip crop), but that box is ~2.3:1 vs. the card's
    // 1.9:1 — the template's object-fit:cover center-crop chewed the
    // narrow histogram down to an unreadable sliver. The map alone (react-
    // leaflet's own ".leaflet-container", lazy-loaded) already tells the
    // story: colored summit dots by elevation across Colorado terrain.
    clip: ".leaflet-container",
    // Default filter range (13000-14000ft) is already exactly this page's
    // premise, so nothing to set there — just wait out the lazy chunk
    // load + Leaflet init + Esri tile fetch. .leaflet-container exists
    // as soon as the map mounts (before markers/tiles paint), so wait for
    // an actual marker rather than the container itself.
    pose: async (page) => {
      await page.waitForSelector(".leaflet-interactive", { state: "visible" });
      await page.waitForTimeout(800);
    },
  },

  "/2025/USAIDSize": {
    // Cold state: guess1 is null, so the pie's arc endAngle is NaN (nothing
    // draws) — needs a drag before there's anything to see. dragTracker's
    // onDragMove reads a state var one render behind the event, so a single
    // mousemove undershoots; move to the target twice to let it converge.
    clip: ".container svg",
    deviceScaleFactor: 2,
    pose: async (page) => {
      const svg = page.locator(".container svg").first();
      const box = await svg.boundingBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      // ~22% around the circle from the top — a readable wedge, not a
      // sliver and not a near-full circle.
      const targetX = cx + 98;
      const targetY = cy - 19;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(targetX, targetY, { steps: 10 });
      await page.mouse.move(targetX, targetY);
      await page.mouse.up();
      await page.waitForTimeout(150);
    },
  },

  "/2025/ForeignAid": {
    // AxisLeft (the country name labels) only renders once
    // guess1SubmittedAtom is true — a hover-only pose leaves the chart
    // unlabeled. Click a bar (selects it, advances step 0->1) then the
    // "submit guess" button (step 1->2, sets guess1Submitted) to get
    // labels + a green selected bar together. Object-fit:cover on this
    // square 600x600 clip keeps only the vertical middle band of the
    // card, so pick the middle bar — the first (tallest) renders near the
    // top edge and would get cropped away entirely.
    clip: ".container svg",
    deviceScaleFactor: 2,
    pose: async (page) => {
      const bars = page.locator(".container svg rect.mark");
      await bars.first().waitFor({ state: "visible" });
      const count = await bars.count();
      await bars.nth(Math.floor(count / 2)).click({ force: true });
      await page
        .getByRole("button", { name: "Click to submit guess!" })
        .click({ force: true });
      await page.waitForTimeout(200);
    },
  },

  "/2025/FederalEmployment": {
    // Default render already has data + the three pulsing guess-region
    // triangles, but at low opacity (0.2-0.4). Clicking one locks it to a
    // solid 0.6 and settles the others at 0.2 — more legible than catching
    // the pulse mid-fade. Chart is 960x500, almost exactly the card's own
    // 1.9:1 aspect, so no distortion from object-fit:cover.
    clip: ".container svg",
    pose: async (page) => {
      await page.locator(".container svg polygon").first().click({ force: true });
      await page.waitForTimeout(300);
    },
  },

  "/2025/DecisionVectorizer": {
    // Both charts ship with real seed data (a fictional job-choice
    // example) baked into App.tsx's initial state, so nothing needs
    // posing — just picking the right one. ValueJoyChart and
    // VectorAdditionChart both render a "value-joy-chart" wrapper and a
    // "chart-svg" svg (yes, both — copy-pasted class name), in that DOM
    // order, so the aggregate vector chart is the *second* .chart-svg.
    // It's the more legible pick as a card: one combined arrow instead of
    // three overlapping per-category ones. Function clips (unlike string
    // ones) get no automatic waitForSelector in capture-og.mjs, so wait
    // for it explicitly before reading its bounding box.
    clip: async (page) => page.locator(".chart-svg").nth(1).boundingBox(),
    deviceScaleFactor: 2,
    pose: async (page) => {
      // page.screenshot({clip}) only captures the current viewport, and
      // the second chart sits below the fold at 1400x900 — scroll it into
      // view first or the clip box lands outside the captured frame.
      await page.locator(".chart-svg").nth(1).scrollIntoViewIfNeeded();
    },
  },

  "/2025/DecisionComponentAnalyzer": {
    // Same seed-data situation as DecisionVectorizer, but this variant has
    // no ValueJoyChart (it uses ComponentSliders instead), so its
    // VectorAdditionChart is the only ".chart-svg" — no nth() needed.
    clip: ".chart-svg",
    deviceScaleFactor: 2,
  },

  "/2025/PizzaAreaComparison": {
    // Default 12"-diameter pizza is already a good picture — no pose
    // needed. Clip spans the pizza circle and the crust/cheese area
    // breakdown square together (two sibling elements, not one
    // container), same bounding-box-union approach as the matching game.
    deviceScaleFactor: 2,
    pose: async (page) => {
      await page.locator(".rectangle-container").waitFor({ state: "visible" });
    },
    clip: async (page) => {
      const pizza = await page.locator(".container > svg").first().boundingBox();
      const rect = await page.locator(".rectangle-container").boundingBox();
      const left = Math.min(pizza.x, rect.x);
      const top = Math.min(pizza.y, rect.y);
      const right = Math.max(pizza.x + pizza.width, rect.x + rect.width);
      const bottom = Math.max(pizza.y + pizza.height, rect.y + rect.height);
      return { x: left, y: top, width: right - left, height: bottom - top };
    },
  },

  "/2025/FuelEconomyTool": {
    // No default chart here (it's a search-and-compare tool, empty until
    // a vehicle is searched, which needs live fueleconomy.gov API calls —
    // too flaky to script). The "Gas Prices & Settings" panel populates
    // from a fast local default on mount, though, and is a reasonable
    // stand-in: real numbers, a slider, an actual UI to look at.
    clip: ".gas-prices-section",
    pose: async (page) => {
      await page.waitForSelector(".gas-prices-section", { state: "visible" });
      await page.waitForTimeout(200);
    },
  },

  "/2025/FuelEconomyCurve": {
    // Unlike FuelEconomyTool, this one seeds from DEFAULT_VEHICLE_DATA (a
    // static pre-fetched bundle, not a live API call) — the scatter plot
    // of default vehicles is already populated shortly after mount, no
    // pose needed beyond waiting for it. .chart-wrapper only exists once
    // vehicles.length > 0, so wait for a plotted circle rather than the
    // wrapper (which would exist first, mid-render).
    clip: ".chart-wrapper svg",
    pose: async (page) => {
      await page.waitForSelector(".chart-wrapper svg circle", { state: "visible" });
      await page.waitForTimeout(200);
    },
  },

  "/2025/SolarAnimation": {
    // Step 0 (cold load) intentionally shows bare axes — currentDayIndex
    // is -1 until the story starts. Step 5 ("Jump to maximum day") pins
    // both the min- and max-generation days on the daily curve chart
    // (red + orange) and shows the year overview with its peak marked —
    // the single richest static frame in the whole stepper. Next/Begin
    // button has no class, just text ending in an arrow.
    clip: async (page) => {
      const svgs = page.locator(".solar-animation-container svg");
      const count = await svgs.count();
      const boxes = [];
      for (let i = 0; i < count; i++) boxes.push(await svgs.nth(i).boundingBox());
      const left = Math.min(...boxes.map((b) => b.x));
      const top = Math.min(...boxes.map((b) => b.y));
      const right = Math.max(...boxes.map((b) => b.x + b.width));
      const bottom = Math.max(...boxes.map((b) => b.y + b.height));
      return { x: left, y: top, width: right - left, height: bottom - top };
    },
    pose: async (page) => {
      const next = page.getByRole("button", { name: /→/ });
      await next.waitFor({ state: "visible" }); // data fetch must resolve first
      for (let i = 0; i < 5; i++) {
        await next.click();
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(300);
    },
  },

  "/2026/WildfireStateTrends": {
    // Two MetricGrid sections exist (mean, extreme) — a string clip
    // auto-.first()s in capture-og.mjs, so this grabs the mean-PM2.5 grid,
    // the story's lead chart. Default state already shows real, colored
    // tiles as soon as the data fetch resolves, no pose needed.
    clip: ".wst-grid",
  },

  "/2025/ImageScrambler": {
    // Cold load has no image and two empty canvases — needs the full
    // load-then-sort flow. Default imageUrl (picsum.photos, a random
    // photo) is already filled in, so just click through it. Clips all
    // three canvas-wrapper columns (original / sorted / animation); the
    // third stays blank until "Animate Return" runs, which is fine — the
    // before/after pair alone tells the story.
    clip: ".canvas-container",
    pose: async (page) => {
      await page.getByRole("button", { name: "Load Image" }).click();
      await page.waitForFunction(() => {
        const c = document.querySelector(".canvas-wrapper canvas");
        return c && c.width > 0;
      }, { timeout: 15000 });
      await page.getByRole("button", { name: "Sort by Hue", exact: true }).click();
      await page.waitForTimeout(500);
    },
  },

  "/2026/FlagColorPropensity": {
    // The over-represented explorer parked on red (fly side, top) with a
    // fake cursor, cropped to the card's 1200:630 so cover trims nothing.
    // The homepage hover video (scripts/capture-flag-tour.mjs) uses this
    // same pose and clip and starts from this exact frame, so the still and
    // the video line up when the video fades in.
    viewport: { width: 1240, height: 900 },
    deviceScaleFactor: 2,
    pose: async (page) => {
      await flagTourSetup(page, { card: true });
      await flagTourMoveTo(page, FLAG_TOUR_STOPS[0]);
    },
    clip: (page) => flagTourClip(page, { card: true }),
  },
};

// ---- Flag tour: shared by the recipe above and scripts/capture-flag-tour.mjs ----

// Stage-relative stops, starting on red so the still is the video's first frame.
export const FLAG_TOUR_STOPS = [
  [0.86, 0.12], // fly top: red
  [0.86, 0.5], // fly middle: white band
  [0.5, 0.49], // dead center: suns, stars, emblems
  [0.62, 0.88], // bottom: green
  [0.12, 0.12], // hoist top: blue cantons
];

const FLAG_FIGURE = ".flc-figure:has(.flc-stage[aria-label*='over-represented'])";

// card: true hides the bar rows and footnote, which are unreadable at
// thumbnail size; the map and the flag grid carry it.
export async function flagTourSetup(page, { card = false } = {}) {
  await page.waitForSelector(`${FLAG_FIGURE} .flc-stage canvas`);
  await page.evaluate(({ sel, card }) => {
    const c = document.createElement("div");
    c.id = "tour-cursor";
    c.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2 L3 19 L7.5 15 L10.5 22 L13.5 20.7 L10.6 14 L17 14 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "-50px", top: "-50px", zIndex: 99999, pointerEvents: "none", marginLeft: "-3px", marginTop: "-2px" });
    document.body.appendChild(c);
    window.addEventListener("mousemove", (e) => {
      c.style.left = e.clientX + "px";
      c.style.top = e.clientY + "px";
    });
    // Headless draws no cursor; the resting pin would sit beside the moving
    // one; "hover a flag for its name" means nothing in a video.
    const st = document.createElement("style");
    st.textContent =
      ".flc-pin{display:none!important}.flc-cap{visibility:hidden!important}" +
      (card ? `${sel} .flc-rows, ${sel} .flc-small{display:none!important}` : "");
    document.head.appendChild(st);
    const f = document.querySelector(sel);
    let h = f.previousElementSibling;
    while (h && !/^H[1-6]$/.test(h.tagName)) h = h.previousElementSibling;
    (h ?? f).scrollIntoView({ block: "start" });
    window.scrollBy(0, -24);
    if (card) {
      // The card clip runs past the figure; blank out the next paragraph there.
      const m = document.createElement("div");
      const top = f.getBoundingClientRect().bottom;
      Object.assign(m.style, { position: "fixed", left: 0, right: 0, top: top + "px", bottom: 0, background: getComputedStyle(document.body).backgroundColor || "#fff", zIndex: 99998 });
      document.body.appendChild(m);
    }
  }, { sel: FLAG_FIGURE, card });
  await page.waitForTimeout(300);
}

export async function flagTourStage(page) {
  return page.locator(`${FLAG_FIGURE} .flc-stage`).boundingBox();
}

export async function flagTourMoveTo(page, [x, y]) {
  const sb = await flagTourStage(page);
  await page.mouse.move(sb.x + x * sb.width, sb.y + y * sb.height);
  await page.waitForTimeout(100);
}

// card: figure only, padded out to 1200:630 with the slack at the bottom
// (where capture-og's title band sits). Otherwise: section heading down to
// the bottom of the figure, for sharing on its own.
export async function flagTourClip(page, { card = false } = {}) {
  return page.evaluate(({ sel, card }) => {
    const f = document.querySelector(sel);
    const r = f.getBoundingClientRect();
    const pad = 20;
    if (card) {
      const width = r.width + 2 * pad;
      return { x: r.left - pad, y: r.top - pad, width, height: Math.round((width * 630) / 1200) };
    }
    let h = f.previousElementSibling;
    while (h && !/^H[1-6]$/.test(h.tagName)) h = h.previousElementSibling;
    const top = (h ?? f).getBoundingClientRect().top;
    return { x: Math.max(0, r.left - pad), y: Math.max(0, top - pad), width: r.width + 2 * pad, height: r.bottom - top + 2 * pad };
  }, { sel: FLAG_FIGURE, card });
}
