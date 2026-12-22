// /2026/BoulderBikeNet Notes: open from a tool card (jumps to its section, closing returns to the card) and from
// the network panel's Advanced section.
//   node tests/bikenet-notes-check.mjs <base_url> <shot_dir>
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
  await page.getByRole("button", { name: "How the plan is picked" }).waitFor();
  // From the Fix explainer
  if (!(await page.locator(".bbn-settings").count())) await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.getByRole("button", { name: /how close the gaps/ }).click();
  await page.waitForTimeout(500);
  // The notes link is on the card's last step
  while (await page.getByRole("button", { name: "Next", exact: true }).count()) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "read my notes" }).click();
  await page.waitForTimeout(500);
  const top = await page.locator("#bbn-note-fix").evaluate((el) => {
    const b = el.closest(".bbn-panel-body").getBoundingClientRect();
    return Math.round(el.getBoundingClientRect().top - b.top);
  });
  console.log(tag, "notes h3s:", flat(await page.locator(".bbn-notes h3").allInnerTexts().then((x) => x.join(" | "))), "| fix heading offset:", top);
  await page.screenshot({ path: `${out}/notes-${tag}-fix.png` });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(300);
  console.log(tag, "back to:", flat(await page.locator(".bbn-tour h2").innerText()), "step", flat(await page.locator(".bbn-tour-count").innerText()));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  // From the panel
  if (!(await page.locator(".bbn-settings").count())) await page.getByRole("button", { name: "How the plan is picked" }).click();
  await page.locator(".bbn-settings").getByRole("button", { name: "read my notes" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/notes-${tag}-panel.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  console.log(tag, "after Esc: method", flat(await page.locator(".bbn-settings input[type=radio]:checked").evaluate((r) => r.parentElement.textContent)), "| notes open:", await page.locator(".bbn-notes").count());
  console.log(tag, "errors", errors);
}
await browser.close();
