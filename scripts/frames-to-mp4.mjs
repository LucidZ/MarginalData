// Encodes numbered PNG frames as an H.264 mp4 in Playwright's own Chromium, for machines without ffmpeg.
// Plays the frames onto a canvas in real time and records it, so it takes as long as the clip.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

export async function framesToMp4(dir, file, { fps, width, bitrate }) {
  const names = readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.route("http://frames.localhost/**", (r) => {
    const f = new URL(r.request().url()).pathname.slice(1);
    return f ? r.fulfill({ contentType: "image/png", body: readFileSync(join(dir, f)) }) : r.fulfill({ contentType: "text/html", body: "<canvas></canvas>" });
  });
  await p.goto("http://frames.localhost/");
  const data = await p.evaluate(async ({ names, fps, width, bitrate }) => {
    const images = [];
    for (const n of names) {
      const blob = await (await fetch(`/${n}`)).blob();
      images.push(await createImageBitmap(blob, { resizeWidth: width, resizeQuality: "high" }));
    }
    const c = document.querySelector("canvas");
    c.width = width;
    c.height = 2 * Math.round(images[0].height / 2);
    const g = c.getContext("2d", { alpha: false });
    const draw = (i) => g.drawImage(images[i], 0, 0, c.width, c.height);
    draw(0);
    const stream = c.captureStream(0), track = stream.getVideoTracks()[0];
    const rec = new MediaRecorder(stream, { mimeType: "video/mp4;codecs=avc1.640028", videoBitsPerSecond: bitrate });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const over = new Promise((r) => (rec.onstop = r));
    rec.start();
    const t0 = performance.now();
    for (let i = 0; i < images.length; i++) {
      while (performance.now() - t0 < (1000 * i) / fps) await new Promise((r) => setTimeout(r, 1));
      draw(i);
      track.requestFrame();
    }
    await new Promise((r) => setTimeout(r, 1000 / fps));
    rec.stop();
    await over;
    const u = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  }, { names, fps, width, bitrate });
  await b.close();
  writeFileSync(file, Buffer.from(data, "base64"));
  console.log(`${names.length} frames, ${names.length / fps} s -> ${file}`);
}
