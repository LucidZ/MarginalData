// /2026/BoulderBikeNet "how it works" steppers (network pane: "Watch how it works"), all three cards. Each step is
// one or two sentences and one map stage: Next plays it, Back jumps to its end, Done/Esc close and keep the method.
// Grow: dots, mesh, build order grows in, example. Fix: dots, gray gaps, picks in rank order, example, Harvard
// quirk. Link: pieces, first connection, the rest with the share counting up. The map draws to canvas, so check
// the screenshots.   node tests/bikenet-fixlink-check.mjs <base_url> <shot_dir>
import { chromium } from "playwright";
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch();
const flat = (s) => s.replace(/\s+/g, " ").trim();
for (const [tag, viewport] of [["desk", { width: 1400, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/2026/BoulderBikeNet`);
  const net = page.getByRole("button", { name: "How the plan is picked" });
  await net.waitFor();
  const open = async (name) => {
    if (!(await page.locator(".bbn-settings").count())) await net.click();
    await page.getByRole("button", { name }).click();
  };
  const state = async () => ({
    count: flat(await page.locator(".bbn-tour-count").innerText()),
    text: flat(await page.locator(".bbn-tour-step").innerText()).slice(0, 160),
    ranks: await page.locator(".bbn-rank").count(),
    seeds: await page.locator(".leaflet-bbn-seeds-pane canvas").count(),
  });
  // Walk a card forward (screenshot each step once its animation is done), then back one step, then close
  const walk = async (name, label, close) => {
    await open(name);
    const n = Number((await page.locator(".bbn-tour-count").innerText()).split(" of ")[1]);
    for (let i = 1; i <= n; i++) {
      if (i > 1) await page.getByRole("button", { name: "Next", exact: true }).click();
      await page.waitForTimeout(i === 1 ? 1200 : 3200);
      console.log(tag, label, JSON.stringify(await state()));
      await page.screenshot({ path: `${out}/${label}-${tag}-${i}.png` });
    }
    console.log(tag, label, "Next on last step:", await page.getByRole("button", { name: "Next", exact: true }).count(), "| Done:", await page.getByRole("button", { name: "Done", exact: true }).count());
    // Back jumps to the previous step's end, no animation
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.waitForTimeout(900);
    console.log(tag, label, "after Back", JSON.stringify(await state()));
    await page.screenshot({ path: `${out}/${label}-${tag}-back.png` });
    if (close === "esc") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.waitForTimeout(700);
    console.log(tag, label, "closed: card", await page.locator(".bbn-tour").count(), "| picked:", flat(await page.locator(".bbn-settings input[type=radio]:checked").evaluate((r) => r.parentElement.textContent)), "| seeds", await page.locator(".leaflet-bbn-seeds-pane canvas").count());
  };
  await walk(/how grow from what's there/i, "grow", "close");
  await walk(/how close the gaps/i, "fix", "close");
  // Fix: Back from the faded example step to the picks brings the gray gaps back
  await open(/how close the gaps/i);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/fix-${tag}-back-unfade.png` });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await walk(/how connect isolated/i, "link", "esc");
  // Keyboard: arrows step the card when focus isn't in the map
  await open(/how connect isolated/i);
  await page.locator(".bbn-tour h2").click();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const a = flat(await page.locator(".bbn-tour-count").innerText());
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(300);
  console.log(tag, "keys: → then ←:", a, "/", flat(await page.locator(".bbn-tour-count").innerText()));
  console.log(tag, "errors", errors);
  await page.close();
}
await browser.close();
