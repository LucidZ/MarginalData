// Smoke test for /2026/BoulderBikeNet (minimal card: From/To, rider preference, ride card with its split table;
// ⓘ About and the network pane hold the rest): the empty glance map, an example route,
// search, dropped pins, About, the network pane's methods and a list click (selects, no Street View card), phone layout. Records transferred bytes per data file.
//   node tests/bikenet-page-check.mjs <base_url> <shot_dir>
// e.g. node tests/bikenet-page-check.mjs http://localhost:5191 tests/screenshots/bikenet
import { chromium } from "playwright";
import { graphReady, loadRide } from "./bikenet-rides.mjs";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/bikenet";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
const sizes = {};
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", async (r) => {
    const u = r.url();
    if (!u.includes("/data/boulder-bikenet/")) return;
    try {
      sizes[u.split("/").pop()] = { body: (await r.body()).length, encoding: r.headers()["content-encoding"] ?? "none" };
    } catch { /* body unavailable */ }
  });
  await page.goto(`${base}/2026/BoulderBikeNet`);
  const t0 = Date.now();
  await graphReady(page);
  console.log(`graph ready ${Date.now() - t0} ms after load`);
  return page;
}

// ---- Desktop ----
const page = await open({ width: 1400, height: 900 });
const header = await page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().height);
const rootTop = await page.evaluate(() => document.querySelector(".bbn-root").getBoundingClientRect());
console.log(`header height ${header}px; app ${Math.round(rootTop.top)}..${Math.round(rootTop.bottom)} of 900`);
await page.waitForTimeout(3500); // tiles + the plan's grow-in
console.log("panel (empty):", (await page.locator(".bbn-panel-body").innerText()).replace(/\s+/g, " "));
const key = (await page.locator(".bbn-maplegend").innerText().catch(() => "(none)")).replace(/\s+/g, " ");
console.log("map key:", key);
check(/BikeNetKit's plan: next 20 mi/.test(key), "key names the plan, with its miles");
check(!/Suggested/.test(key), "no \"Suggested\" left in the key");
check(await page.locator(".bbn-maplegend input[type=checkbox]").count() === 4, "four rows switch on and off (Protected, Painted, Crashes, the plan)");
await page.getByLabel("Bike crashes 2018–24").check();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/1c-key-crashes.png` });
await page.getByLabel("Bike crashes 2018–24").uncheck();
// The plan's checkbox is the Today/plan switch. Turning it on under 5 mi goes back to 20; the key never changes size
{
  const plan = page.locator(".bbn-maplegend-plan input"), range = page.locator(".bbn-maplegend-range");
  const size = async () => { const r = await page.locator(".bbn-maplegend").boundingBox(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
  const row = async () => (await page.locator(".bbn-maplegend-plan").innerText()).replace(/\s+/g, " ").trim();
  const todayOn = async () => await page.getByRole("radio", { name: /^Today/ }).getAttribute("aria-checked") === "true";
  const full = await size();
  const flip = async (mi) => {
    await range.fill(String(mi));
    const at = [await row(), await size()];
    await plan.uncheck();
    check(await todayOn() && await size() === full, `unchecking the plan at ${mi} mi picks Today, key stays ${full}`);
    await plan.check();
    await page.waitForTimeout(2000);
    check(!(await todayOn()), "checking it picks the plan");
    return at;
  };
  const [zero, zeroSize] = await flip(0);
  check(zero === "BikeNetKit's plan: next 0 mi" && zeroSize === full, `at 0 the key says "${zero}", same size`);
  check(/next 20 mi/.test(await row()), `turned back on at 0: ${await row()}`);
  await flip(4.5);
  check(/next 20 mi/.test(await row()), `turned back on at 4.5: ${await row()}`);
  await flip(12);
  check(/next 12 mi/.test(await row()), `turned back on at 12: ${await row()}`);
  await range.fill("0");
  await page.getByRole("radio", { name: /^Today/ }).click();
  await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
  await page.waitForTimeout(2000);
  check(/next 20 mi/.test(await row()), `the route panel's switch does the same: ${await row()}`);
}
const card = await page.locator(".bbn-panel").boundingBox();
console.log(`card ${Math.round(card.width)}x${Math.round(card.height)} at ${Math.round(card.x)},${Math.round(card.y)}`);
await page.screenshot({ path: `${out}/1-route-empty.png` });

const clear = () => page.getByRole("button", { name: "Clear", exact: true }).click();
await loadRide(page, 0);
await page.waitForSelector(".bbn-split-dist");
await page.waitForTimeout(1200);
console.log("example route:", (await page.locator(".bbn-ride").innerText()).replace(/\s+/g, " "));
console.log("map key after route:", await page.locator(".bbn-maplegend").count());
await page.screenshot({ path: `${out}/4-route-example.png` });
check(await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).count() === 1, "switch row says \"With BikeNetKit's plan\"");
await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
await page.waitForTimeout(800);
console.log("with the plan:", (await page.locator(".bbn-ride").innerText()).replace(/\s+/g, " "));
await page.screenshot({ path: `${out}/4c-route-plan.png` });
console.log("split:", (await page.locator(".bbn-split").innerText()).replace(/\s+/g, " ").slice(0, 400));
await page.screenshot({ path: `${out}/4d-route-plan-details.png` });
await page.getByRole("radio", { name: /^Today/ }).click();
const split = async () => (await page.locator(".bbn-split").innerText()).replace(/\s+/g, " ");
console.log("  split (protected):", await split());

check(await page.getByRole("button", { name: "Settings" }).count() === 0, "no Settings button left");
// Rider preference row on the card: three fixed stops, no per-ride markings
check(await page.locator(".bbn-pref-stop").count() === 3, "preference row has 3 stops");
check(await page.locator('.bbn-pref-stop.on[data-p="protected"]').count() === 1, "preference starts on Protected Paths");
const prefHead = (await page.locator(".bbn-pref-head").innerText()).replace(/\s+/g, " ");
check(/^Rider preference Protected Paths$/.test(prefHead), `row reads "Rider preference" + the stop (${prefHead})`);
await page.locator(".bbn-pref").screenshot({ path: `${out}/4f-preference-row.png` });
check(await page.getByRole("button", { name: /^Options/ }).count() === 0, "no Options button (the preference row is enough)");
check(/^Distance [\d.]+ mi [\d.]+ mi$/.test((await page.locator(".bbn-split-dist").innerText()).replace(/\s+/g, " ")), "distance heads the split table, today and plan");
check(/^Riding time \d+ min \d+ min$/.test((await page.locator(".bbn-split-time").innerText()).replace(/\s+/g, " ")), "riding time row, today and plan");
// The table isn't a control (55ca5f4): the switch picks the network, the table bolds its column
check(await page.locator(".bbn-split-two th.sel", { hasText: "Today" }).count() === 1, "Today column bold while Today is picked");
await page.getByRole("radio", { name: /^With BikeNetKit's plan/ }).click();
check(await page.locator(".bbn-split-two th.sel", { hasText: "Plan" }).count() === 1, "Plan column bold once the plan is picked");
await page.getByRole("radio", { name: /^Today/ }).click();
check(await page.locator(".bbn-ride").getByText("not the City of Boulder").count() === 0, "no whose-plan note on the ride card");
check(await page.getByRole("button", { name: "The sidewalk" }).count() === 0, "sidewalk preference removed (folded into rider preference)");
// Protected Paths takes sidewalks open to bikes over painted lanes on big streets; Fastest stays on the road
await page.locator('.bbn-pref-stop[data-p="fastest"]').click();
await page.waitForTimeout(600);
console.log("  fastest:", (await page.locator(".bbn-split-dist").textContent()).trim(), "|", await split());
await page.locator('.bbn-pref-stop[data-p="protected"]').click();
await page.waitForTimeout(600);
console.log("  protected:", (await page.locator(".bbn-split-dist").textContent()).trim(), "|", await split());
const sidewalkInfo = page.locator(".bbn-split tr", { hasText: "Sidewalk or path open to bikes" }).locator(".bbn-info");
if (await sidewalkInfo.count()) await sidewalkInfo.click();
console.log("  sidewalk note:", await page.locator(".bbn-split-note").first().textContent().catch(() => "(none)"));
await page.screenshot({ path: `${out}/4a-route-protected.png` });
// Drag along the track snaps to stops: protected at the left end, fastest at the right
const track = await page.locator(".bbn-pref-track").boundingBox();
const order = await page.evaluate(() => [...document.querySelectorAll(".bbn-pref-stop")].map((b) => b.dataset.p).join(" "));
check(order === "protected lanes fastest", `stops run protected → fastest (${order})`);
await page.mouse.move(track.x + 4, track.y + track.height / 2);
await page.mouse.down();
check(await page.locator('.bbn-pref-stop.on[data-p="protected"]').count() === 1, "press at the left end picks Protected Paths");
await page.mouse.move(track.x + track.width * 0.5, track.y + track.height / 2, { steps: 6 });
check(await page.locator('.bbn-pref-stop.on[data-p="lanes"]').count() === 1, "drag to the middle snaps to Painted Lanes");
await page.mouse.up();
await page.reload();
await graphReady(page);
check(await page.locator(".bbn-pref").count() === 0, "no preference row before a route");
await loadRide(page, 0);
await page.waitForSelector(".bbn-split-dist");
check(await page.locator('.bbn-pref-stop.on[data-p="lanes"]').count() === 1, "preference kept across reload");
await page.locator('.bbn-pref-stop[data-p="protected"]').click();

// Search: address in From, place name in To
await clear();
const from = page.getByPlaceholder("From: search or tap the map");
await from.click();
const ts = Date.now();
await from.fill("1777 broad");
await page.waitForSelector(".bbn-results li");
console.log(`search "1777 broad" (${Date.now() - ts} ms):`, (await page.locator(".bbn-results").innerText()).replace(/\n/g, " | "));
await page.keyboard.press("Enter");
const to = page.getByPlaceholder("To: search or tap the map");
await to.click();
await to.fill("norlin");
await page.waitForSelector(".bbn-results li");
console.log('search "norlin":', (await page.locator(".bbn-results").innerText()).replace(/\n/g, " | "));
await page.locator(".bbn-results li").first().click();
await page.waitForSelector(".bbn-split-dist");
console.log("searched route:", (await page.locator(".bbn-split-dist").textContent()).trim());
for (const q of ["pearl st", "king soopers", "cu", "29th st mall", "the hill", "newlands"]) {
  await to.fill(q);
  await page.waitForTimeout(150);
  console.log(`  "${q}":`, (await page.locator(".bbn-results").innerText().catch(() => "(none)")).replace(/\n/g, " | ").slice(0, 160));
}
await to.press("Escape");
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/4b-route-search.png` });

// Drop pins by clicking the map
await clear();
const box = await page.locator(".bbn-map").boundingBox();
await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.35);
await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.65);
await page.waitForSelector(".bbn-split-dist");
console.log("clicked pins route:", (await page.locator(".bbn-split-dist").textContent()).trim(), "| labels:", await page.locator(".bbn-search input").evaluateAll((els) => els.map((e) => e.value)));
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/5-route-pins.png` });


// About
await page.getByRole("button", { name: "About this map" }).click();
const about = (await page.locator(".bbn-about").innerText()).replace(/\s+/g, " ");
console.log("about:", about.slice(0, 200));
check(about.split(" ").length < 125 && about.includes("isn't the City's plan") && about.includes("There may be mistakes"), `About is short, and says whose plan this isn't (${about.split(" ").length} words)`);
check((await page.locator(".bbn-title button").evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")))).join() === "Back to your route,How the plan is picked,About this map", "ⓘ is the last icon");
{
  const [note] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "send me a note" }).click()]);
  await note.locator("#contact").waitFor();
  await note.waitForTimeout(500);
  check(await note.locator("#contact").evaluate((h) => h.getBoundingClientRect().top < innerHeight - 200), "its note link opens the contact form, on screen, in a new tab");
  await note.close();
}
await page.screenshot({ path: `${out}/5a-about.png` });
await page.getByRole("button", { name: "Back to your route" }).click();

// Network pane: the whole plan on the map, its list; a list click selects it (no Street View card)
await clear();
await page.getByRole("button", { name: "How the plan is picked" }).click();
await page.waitForSelector(".bbn-picks tbody tr");
check(await page.locator(".bbn-maplegend-range").count() === 1, "map key (and its slider) stays up in the network pane");
check(await page.locator(".bbn-maplegend-plan input").isDisabled() && await page.locator(".bbn-maplegend-plan input").isChecked(), "the plan's checkbox is on and locked there");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/6-network.png` });
await page.locator(".bbn-picks tbody button").first().click();
await page.waitForTimeout(1000);
check(await page.locator(".bbn-photo").count() === 0, "list click opens no Street View card");
await page.screenshot({ path: `${out}/7-network-selected.png` });

console.log("selected list item:", await page.locator(".bbn-picks tr.on").innerText());

// The three methods only (scratch, agree and the data versions were cut for the MVP)
const methods = await page.locator(".bbn-network .bbn-pick-label").allTextContents();
console.log("network methods:", methods.join(" | "), methods.length === 3 ? "OK" : "FAIL: expected 3");
await page.getByRole("radio", { name: "Close the gaps" }).click();
await page.waitForTimeout(500);
console.log("fix list:", (await page.locator(".bbn-picks tbody").innerText()).replace(/\s+/g, " ").slice(0, 120));
await page.screenshot({ path: `${out}/8-advanced-fix.png` });
await page.getByRole("radio", { name: "Grow from what's there" }).click();


// ---- Phone ----
const phone = await open({ width: 390, height: 844 });
await phone.waitForTimeout(1500);
console.log("phone sheet (peek):", JSON.stringify(await phone.locator(".bbn-panel").boundingBox()));
await phone.screenshot({ path: `${out}/9-phone-peek.png` });
await loadRide(phone, 0);
await phone.waitForSelector(".bbn-split-dist");
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/10-phone-route.png`, fullPage: true });
const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
console.log(`phone horizontal overflow: ${overflow}px`);

console.log("data responses:", JSON.stringify(sizes));
console.log("errors:", errors.length ? errors : "none");
await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
