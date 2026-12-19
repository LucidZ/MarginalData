// Street View card: the person opens it, and its link opens one named popup window, not a tab.
// Desktop: drop the person, check the wording, click the link (a popup opens, the line says it's open),
// drop the person somewhere else (the line resets), click again (the same window is reused, now at the
// new spot). Phone: the link is a plain new-tab link. Google requests are blocked, so no network needed.
// node tests/bikenet-photo-check.mjs [base] [outDir]   (exits 1 on a failed check)
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:5181";
const out = process.argv[3] ?? ".";
const browser = await chromium.launch();
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

async function open(vp, touch) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  await ctx.route(/google\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Street View stub</title>" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  await page.waitForSelector(".bbn-peg-btn");
  await page.waitForTimeout(3000); // graph.json
  const map = await page.locator(".bbn-map").boundingBox();
  const at = (fx, fy) => ({ x: map.x + map.width * fx, y: map.y + map.height * fy });
  const centre = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const dropPerson = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 16 });
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  const note = () => page.locator(".bbn-photo-note").textContent().catch(() => "(no card)");
  return { ctx, page, at, centre, dropPerson, note };
}

// Desktop
{
  const { ctx, page, at, centre, dropPerson, note } = await open({ width: 1400, height: 900 }, false);
  await dropPerson(await centre(".bbn-peg-btn"), at(0.55, 0.45));
  check(await page.locator(".bbn-photo").count() === 1, "person drop opens the card");
  check((await page.locator(".bbn-photo a").textContent()) === "Open in Google Street View ↗", "link text");
  check((await note()) === "Opens in a new window. Close it to come back here.", `note before click: "${await note()}"`);
  await page.screenshot({ path: `${out}/photo-desktop-card.png` });

  const [popup] = await Promise.all([ctx.waitForEvent("page"), page.locator(".bbn-photo a").click()]);
  await popup.waitForLoadState().catch(() => {});
  const firstUrl = popup.url();
  check(/map_action=pano/.test(firstUrl), `popup opened at Street View (${firstUrl.slice(0, 80)}…)`);
  check(await popup.evaluate(() => window.name) === "bbn-streetview", "popup is the named window");
  check(page.url().includes("/2026/BoulderBikeNet"), "page stays on the map");
  check((await note()) === "Street View is open in another window.", `note after click: "${await note()}"`);
  await page.screenshot({ path: `${out}/photo-desktop-opened.png` });

  await dropPerson(await centre(".bbn-peg-stand .bbn-peg-man"), at(0.62, 0.55));
  check((await note()) === "Opens in a new window. Close it to come back here.", `note resets for a new spot: "${await note()}"`);
  await page.locator(".bbn-photo a").click();
  await page.waitForTimeout(800);
  check(ctx.pages().length === 2, `second click reuses the window (${ctx.pages().length} pages open)`);
  check(popup.url() !== firstUrl && /map_action=pano/.test(popup.url()), "reused window moved to the new spot");
  await ctx.close();
}

// Phone: plain new tab
{
  const { ctx, page, at, centre, note } = await open({ width: 390, height: 844 }, true);
  const cdp = await page.context().newCDPSession(page);
  const from = await centre(".bbn-peg-btn"), to = at(0.55, 0.3);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= 16; i++)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 16, y: from.y + ((to.y - from.y) * i) / 16 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  check(await page.locator(".bbn-photo").count() === 1, "phone: person drop opens the card");
  check((await page.locator(".bbn-photo a").getAttribute("target")) === "_blank", "phone: link opens a new tab");
  check((await note()) === "Opens in a new tab.", `phone note: "${await note()}"`);
  await page.screenshot({ path: `${out}/photo-phone-card.png` });
  await ctx.close();
}

await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
