// Step 1 of the FlagColors pipeline: download every national flag as SVG
// (flagcdn.com, public-domain flag artwork) and rasterize each one in
// Chromium three ways:
//   data/raw/flag-colors/svg/<code>.svg      the source file (cached; delete to re-fetch)
//   data/raw/flag-colors/small/<code>.png    240x160, stretched to 3:2, antialiased  -> atlas + color classes
//   data/raw/flag-colors/crisp/<code>.png    1500 px wide, true aspect, no antialiasing -> exact palette counts
//   data/raw/flag-colors/full/<code>.png     720 px wide, true aspect, antialiased  -> palette section display
// It also renders the San Marino history drawings listed in
// scripts/flag_colors_history.json (Wikimedia Commons) into data/raw/flag-colors/history/.
// Step 2 is scripts/generate_flag_colors_data.py.
//
//   node scripts/render-flag-colors.mjs [--history]   (--history: only the history drawings)
import { chromium } from "playwright";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = path.join(root, "data/raw/flag-colors");
for (const d of ["svg", "small", "crisp", "full"]) mkdirSync(path.join(raw, d), { recursive: true });
const countries = JSON.parse(readFileSync(path.join(root, "scripts/flag_colors_countries.json"), "utf8"));

// Give every SVG a viewBox (some only carry width/height) so it can be drawn
// at any size; `stretch` also sets preserveAspectRatio="none".
function prepare(svg, { stretch, crisp }) {
  const open = svg.match(/<svg\b[^>]*>/)[0];
  const num = (a) => {
    const m = open.match(new RegExp(`\\s${a}="([\\d.]+)`));
    return m ? +m[1] : null;
  };
  let tag = open;
  if (!/viewBox=/.test(tag)) tag = tag.replace("<svg", `<svg viewBox="0 0 ${num("width")} ${num("height")}"`);
  tag = tag.replace(/\s(width|height|preserveAspectRatio)="[^"]*"/g, "");
  if (stretch) tag = tag.replace("<svg", '<svg preserveAspectRatio="none"');
  let out = svg.replace(open, tag);
  if (crisp) out = out.replace(tag, `${tag}<style>*{shape-rendering:crispEdges}</style>`);
  return out;
}
function aspect(svg) {
  const open = svg.match(/<svg\b[^>]*>/)[0];
  const vb = open.match(/viewBox="([^"]+)"/);
  if (vb) {
    const [, , w, h] = vb[1].trim().split(/[\s,]+/).map(Number);
    return w / h;
  }
  return +open.match(/\swidth="([\d.]+)/)[1] / +open.match(/\sheight="([\d.]+)/)[1];
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<canvas id=c></canvas>");

async function rasterize(svg, w, h, file) {
  const b64 = await page.evaluate(
    async ({ svg, w, h }) => {
      const img = new Image();
      img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
      await img.decode();
      const c = document.getElementById("c");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return c.toDataURL("image/png").split(",")[1];
    },
    { svg, w, h }
  );
  writeFileSync(file, Buffer.from(b64, "base64"));
}

// San Marino through time (scripts/flag_colors_history.json): Wikimedia Commons
// drawings, rendered crisp + full like the national flags, into history/.
// `--history` renders only these.
const onlyHistory = process.argv.includes("--history");
const history = JSON.parse(readFileSync(path.join(root, "scripts/flag_colors_history.json"), "utf8"));
for (const d of ["svg", "crisp", "full"]) mkdirSync(path.join(raw, "history", d), { recursive: true });
for (const { id, file } of history) {
  const svgPath = path.join(raw, "history", "svg", `${id}.svg`);
  if (!existsSync(svgPath)) {
    const r = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`, {
      headers: { "User-Agent": "flag-colors-render/1.0" },
    });
    if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
    writeFileSync(svgPath, await r.text());
  }
  const svg = readFileSync(svgPath, "utf8");
  const a = aspect(svg);
  await rasterize(prepare(svg, { crisp: true }), 1500, Math.round(1500 / a), path.join(raw, "history", "crisp", `${id}.png`));
  await rasterize(prepare(svg, {}), 720, Math.round(720 / a), path.join(raw, "history", "full", `${id}.png`));
  process.stdout.write(id + " ");
}

for (const { code } of onlyHistory ? [] : countries) {
  const svgPath = path.join(raw, "svg", `${code}.svg`);
  if (!existsSync(svgPath)) {
    const r = await fetch(`https://flagcdn.com/${code}.svg`);
    if (!r.ok) throw new Error(`${code}: HTTP ${r.status}`);
    writeFileSync(svgPath, await r.text());
  }
  const svg = readFileSync(svgPath, "utf8");
  const a = aspect(svg);
  await rasterize(prepare(svg, { stretch: true }), 240, 160, path.join(raw, "small", `${code}.png`));
  await rasterize(prepare(svg, { crisp: true }), 1500, Math.round(1500 / a), path.join(raw, "crisp", `${code}.png`));
  await rasterize(prepare(svg, {}), 720, Math.round(720 / a), path.join(raw, "full", `${code}.png`));
  process.stdout.write(code + " ");
}
await browser.close();
console.log("\ndone", onlyHistory ? 0 : countries.length, "flags,", history.length, "history");
