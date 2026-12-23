// The site's router (src/2026/BoulderBikeNet/routing.ts) against route_time.py on the shipped graph:
// expected routes come from scripts/boulder_bikenet/routing_parity.py (tests/bikenet-routing-parity.json;
// regenerate it after re-exporting graph.json). Also times the searches.
//   node tests/bikenet-routing-parity.mjs
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const out = join(tmpdir(), `bbn-routing-${process.pid}.mjs`);
await build({ entryPoints: ["src/2026/BoulderBikeNet/routing.ts"], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const { BikeGraph } = await import(pathToFileURL(out).href);
const D = JSON.parse(readFileSync("public/data/boulder-bikenet/graph.json", "utf8"));
const X = JSON.parse(readFileSync("tests/bikenet-routing-parity.json", "utf8"));
let t0 = performance.now();
const g = new BikeGraph(D);
console.log(`graph built in ${(performance.now() - t0).toFixed(0)} ms`);
if (X.graph_osm_source !== D.osm_source) console.warn("expected routes were made on another OSM snapshot");

let fails = 0, exact = 0;
const times = {};
for (const r of X.routes) {
  const a = g.nodeLatLng(r.a), b = g.nodeLatLng(r.b);
  if (g.snap(a) !== r.a || g.snap(b) !== r.b) { console.log("skip: node doesn't snap to itself", r.a, r.b); continue; }
  t0 = performance.now();
  const R = g.route(a, b, undefined, [r.stop])?.byProfile[r.stop];
  (times[r.stop] ??= []).push(performance.now() - t0);
  const min = R ? R.sec / 60 : NaN;
  const dm = R ? Math.abs(R.m - r.m) / r.m : 1, dt = Math.abs(min - r.min) / r.min, dc = R ? Math.abs(R.cost - r.cost) / r.cost : 1;
  if (dm < 0.001 && dt < 0.001) exact++;
  // Near-equal costs (lengths are rounded to 0.1 m in graph.json) can break a tie the other way, and the
  // tied routes can differ in time: what the router minimises must still agree
  else if (!(dc < 0.001)) {
    fails++;
    console.log(`MISMATCH ${r.stop} ${r.a}->${r.b}: python ${r.m} m ${r.min} min cost ${r.cost}, ts ${R?.m.toFixed(1)} m ${min.toFixed(3)} min cost ${R?.cost.toFixed(1)}`);
  }
}
for (const [s, ts] of Object.entries(times)) {
  ts.sort((x, y) => x - y);
  console.log(`${s}: median ${ts[ts.length >> 1].toFixed(1)} ms, max ${ts[ts.length - 1].toFixed(1)} ms per route`);
}
console.log(`${exact}/${X.routes.length} identical, ${fails} mismatches`);
process.exit(fails ? 1 : 0);
