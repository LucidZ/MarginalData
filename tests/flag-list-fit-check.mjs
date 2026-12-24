// FlagList "fit" boxes (fixed height, thumbnails shrink, no inner scroll): moves the
// pin / slider / tabs on Propensity and checks the panel, the page below it and
// the list box keep their size, on desktop and phone.
//   node tests/flag-list-fit-check.mjs <base_url> <shot_dir>
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:5173";
const out = process.argv[3] ?? "tests/screenshots/flag-list-fit";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const errs = [];
for (const [tag, vp] of [["desktop", { width: 1300, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
  const p = await b.newPage({ viewport: vp, hasTouch: tag === "phone" });
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base + "/2026/FlagColorPropensity");
  await p.waitForSelector(".flc-figure .flc-flags.is-fit .flc-flagbtn");
  const fig = (await p.$$(".flc-figure"))[0];
  await fig.scrollIntoViewIfNeeded();
  const stage = await fig.$(".flc-stage");
  const measure = () => fig.evaluate((f) => {
    const box = f.querySelector(".flc-flags.is-fit");
    const next = f.nextElementSibling ?? f.parentElement.nextElementSibling;
    return {
      n: box.querySelectorAll(".flc-flagbtn").length,
      tw: box.querySelector(".flc-thumb")?.offsetWidth ?? 0,
      boxH: box.clientHeight, scrolls: box.scrollHeight > box.clientHeight + 1,
      lastBottom: Math.round((box.lastElementChild?.getBoundingClientRect().bottom ?? 0) - box.getBoundingClientRect().top),
      panelH: Math.round(f.querySelector(".flc-panel").getBoundingClientRect().height),
      nextTop: Math.round(next.getBoundingClientRect().top + scrollY),
    };
  });
  const seen = [];
  const sb = await stage.boundingBox();
  for (const tab of [0, 5, 1]) {
    await (await fig.$$(".flc-tab"))[tab].click();
    for (const slider of ["min", "avg"]) {
      if (slider === "min") await fig.$eval("input[type=range]", (el) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; s.call(el, el.min); el.dispatchEvent(new Event("input", { bubbles: true })); });
      for (const [x, y] of [[0.05, 0.1], [0.5, 0.5], [0.95, 0.9], [0.3, 0.95]]) {
        await p.mouse.click(sb.x + x * sb.width, sb.y + y * sb.height);
        await p.waitForTimeout(60);
        seen.push(await measure());
      }
    }
  }
  const uniq = (k) => [...new Set(seen.map((s) => s[k]))];
  console.log(tag, "counts", uniq("n").sort((a, c) => a - c).join(","), "| thumb widths", uniq("tw").join(","));
  console.log(tag, "boxH", uniq("boxH"), "panelH", uniq("panelH"), "nextTop", uniq("nextTop"), "scrolls", uniq("scrolls"), "overflow", seen.filter((s) => s.lastBottom > s.boxH).length);
  const big = seen.reduce((a, c) => (c.n > a.n ? c : a));
  console.log(tag, "biggest list", big);
  await fig.screenshot({ path: `${out}/${tag}.png` });
  await p.close();
}
console.log("errors:", errs);
await b.close();
