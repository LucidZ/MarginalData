// Records the "most over-represented color at each spot" explorer as a looping
// cursor tour (fly red -> white band -> center suns -> bottom green -> canton
// blue -> back to red), then encodes it with ffmpeg.
//
//   node scripts/capture-flag-tour.mjs <base_url> [--card] [--out=<dir>] [--ffmpeg=<path>]
//
// default:  section heading + full figure, for sharing on its own
//           -> <out>/flag-tour.gif and <out>/flag-tour.mp4 (out: tests/screenshots/flag-tour)
// --card:   the homepage hover video, same pose and 1200:630 clip as the OG
//           recipe in og-recipes.mjs, so frame 0 is the OG still
//           -> public/og/flag-color-propensity.mp4
// Stops and the pose live in og-recipes.mjs (FLAG_TOUR_STOPS, flagTour*).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { FLAG_TOUR_STOPS, RECIPES, flagTourClip, flagTourMoveTo, flagTourSetup, flagTourStage } from "./og-recipes.mjs";

const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const base = args.find((a) => !a.startsWith("--")) ?? "http://localhost:5173";
const card = args.includes("--card");
const out = opt("out") ?? (card ? "public/og" : "tests/screenshots/flag-tour");
const ffmpeg = opt("ffmpeg") ?? "ffmpeg";
const FPS = 15;
const MOVE = 0.9; // seconds per move
const HOLD = 1.6; // seconds parked on each spot

const frames = join(out, ".flag-tour-frames");
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });

const recipe = RECIPES["/2026/FlagColorPropensity"];
const b = await chromium.launch();
const p = await b.newPage({ viewport: recipe.viewport, deviceScaleFactor: recipe.deviceScaleFactor });
await p.goto(base + "/2026/FlagColorPropensity");
await flagTourSetup(p, { card });
const clip = await flagTourClip(p, { card });
const sb = await flagTourStage(p);
const at = ([x, y]) => [sb.x + x * sb.width, sb.y + y * sb.height];

let n = 0;
const name = (i) => join(frames, `f${String(i).padStart(4, "0")}.png`);
const shot = async () => p.screenshot({ path: name(n++), clip });
const hold = async (secs) => {
  const first = n;
  await shot();
  for (let i = 1; i < Math.round(secs * FPS); i++) copyFileSync(name(first), name(n++));
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

await flagTourMoveTo(p, FLAG_TOUR_STOPS[0]);
let cur = at(FLAG_TOUR_STOPS[0]);
for (let s = 0; s < FLAG_TOUR_STOPS.length; s++) {
  await hold(HOLD);
  const to = at(FLAG_TOUR_STOPS[(s + 1) % FLAG_TOUR_STOPS.length]);
  const [x0, y0] = cur;
  const [dx, dy] = [to[0] - x0, to[1] - y0];
  const len = Math.hypot(dx, dy);
  const bow = 0.08 * len; // slight arc so it reads as a hand, not a robot
  const steps = Math.round(MOVE * FPS);
  for (let i = 1; i <= steps; i++) {
    // The last step lands back on stop 0, which is the next hold's (or the loop's) first frame.
    if (s === FLAG_TOUR_STOPS.length - 1 && i === steps) break;
    const t = ease(i / steps);
    const arc = Math.sin(Math.PI * t) * bow;
    await p.mouse.move(x0 + dx * t - (dy / len) * arc, y0 + dy * t + (dx / len) * arc);
    await shot();
  }
  cur = to;
}
await b.close();
console.log(`${n} frames, clip ${Math.round(clip.width)}x${Math.round(clip.height)} css px`);

const inArgs = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "f%04d.png")];
const mp4 = (file, width, crf) =>
  execFileSync(ffmpeg, [
    ...inArgs,
    "-vf", `scale=${width}:-2:flags=lanczos`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", String(crf),
    "-an", "-movflags", "+faststart", file,
  ]);
if (card) {
  // Thumb is 260 css px on desktop, full width on phones (no hover there): 800 px covers 2x retina.
  mp4(join(out, "flag-color-propensity.mp4"), 800, 26);
  console.log("wrote", join(out, "flag-color-propensity.mp4"));
} else {
  execFileSync(ffmpeg, [
    ...inArgs,
    "-vf", "scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
    "-loop", "0", join(out, "flag-tour.gif"),
  ]);
  mp4(join(out, "flag-tour.mp4"), 1600, 20);
  console.log("wrote", join(out, "flag-tour.gif"), "and", join(out, "flag-tour.mp4"));
}
if (!process.env.KEEP_FRAMES) rmSync(frames, { recursive: true, force: true });
