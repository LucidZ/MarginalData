import { useEffect, useRef } from "react";
import { thresholdsFor } from "../../I70Crossfilter/capacity";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import { CAR_M, FLASH_S, MPS_PER_MPH, prefersReducedMotion } from "../lanes";

// The story's aside on what a count can't see (FlowVsSpeed, cut down): three
// lanes at 60, 30 and 10 mph, each passing the same cars an hour through one
// counter. Drawn in the story's palette: green cars, the counter dark like
// 1996's line, gold on whatever the step is reading (the tallies, or the time
// the 10 mph lane takes).

const SPEEDS = [60, 30, 10];
const TRIP_MI = 10;
/** Sim seconds per real second: a car every 1.5 s instead of every 3. */
const PACE = 2;
/** Cars drawn this much longer than life so they read as cars; even at 10 mph there's still road between them. */
const CAR_DRAW = 1.6;
/** Keep moving this long after going inactive, while the layer fades out (index's dip fade). */
const FADE_OUT_MS = 600;

/** A top-down car facing right: body, rear window, darker roof, windshield. `x` is the rear bumper. */
const drawCar = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, body: string) => {
  const top = y - h / 2;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(x, top, w, h, h * 0.38);
  ctx.fill();
  const inset = h * 0.17;
  const glass = (x0: number, x1: number) => {
    ctx.beginPath();
    ctx.roundRect(x + w * x0, top + inset, w * (x1 - x0), h - inset * 2, Math.min(2, h * 0.15));
    ctx.fill();
  };
  ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
  glass(0.26, 0.58);
  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  glass(0.12, 0.24);
  glass(0.6, 0.77);
};

/** About what one tunnel lane carries on a winter weekend: CDOT's capacity for the two lanes, halved. */
const tunnelLane = () => {
  const caps = (["wb", "eb"] as const).map((d) => thresholdsFor("tunnel", d)?.cap.lo ?? 2400);
  return Math.round(Math.min(...caps) / 2 / 100) * 100;
};
export const LANE_FLOW = tunnelLane();

/** Always minutes, so the column reads in one unit (60 min, not 1 hr). */
const fmtTrip = (mph: number) => `${Math.round((TRIP_MI / mph) * 60)} min`;

export type LanesFocus = "count" | "tally" | "time";

interface Props {
  /** Showing: the cars run. Hidden, they stop once the fade-out is over, and the tally starts over next time. */
  active: boolean;
  focus: LanesFocus;
  height: number;
}

export default function CountLanes({ active, focus, height }: Props) {
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The tally starts when the aside comes into view and runs on across its steps.
  const tRef = useRef<number | null>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const wasActive = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || width <= 0) return;
    if (active && !wasActive.current) tRef.current = null;
    wasActive.current = active;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const compact = width < 560;
    const headway = 3600 / LANE_FLOW;
    const roadM = compact ? 110 : 190;
    const counterM = roadM * 0.62;
    const left = compact ? 50 : 70;
    // The tallies and trip times are the figure's takeaways: the biggest type in it, not axis labels.
    const colW = compact ? 62 : 104;
    const right = colW * 2;
    const roadW = width - left - right;
    const pxPerM = roadW / roadM;
    const xOf = (m: number) => left + m * pxPerM;
    // Rows at a fixed pitch, the block centred in the chart's height.
    const rowH = Math.min((height - 52) / SPEEDS.length, compact ? 64 : 80);
    const head = (height - rowH * SPEEDS.length) / 2 + 8;
    const laneH = Math.min(compact ? 26 : 34, rowH * 0.5);
    const carW = CAR_M * CAR_DRAW * pxPerM;
    const carH = Math.max(7, Math.min(carW * 0.5, laneH * 0.56));
    const fadeW = compact ? 16 : 28;
    // Value size: as big as the design wants, shrunk only if the widest value wouldn't fit its column.
    ctx.font = `700 100px system-ui, sans-serif`;
    const widest = Math.max(...SPEEDS.map((m) => ctx.measureText(fmtTrip(m)).width));
    const valuePx = Math.min(compact ? 19 : 26, Math.floor((100 * (colW - 8)) / widest));
    // Start with the road already full, the counter about to log its first car.
    if (tRef.current == null) tRef.current = -headway / 2;

    const draw = () => {
      const css = getComputedStyle(canvas);
      const v = (n: string) => css.getPropertyValue(n).trim();
      const t = tRef.current ?? 0;
      const f = focusRef.current;
      const counted = Math.max(0, Math.floor(t / headway) + 1);
      const flashing = t - Math.floor(t / headway) * headway < FLASH_S * PACE;
      const fs = compact ? 11 : 12;
      ctx.clearRect(0, 0, width, height);

      // Column heads, the chart's axis-label style.
      ctx.font = `${fs}px system-ui, sans-serif`;
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = v("--muted");
      ctx.textAlign = "left";
      ctx.fillText("Speed", 0, head - 12);
      ctx.textAlign = "center";
      ctx.fillStyle = f === "tally" ? v("--gold-ink") : v("--muted");
      ctx.fillText("Counted", width - right + colW / 2, head - 12);
      ctx.fillStyle = f === "time" ? v("--gold-ink") : v("--muted");
      ctx.fillText(compact ? `${TRIP_MI} mi` : `${TRIP_MI} miles take`, width - colW / 2, head - 12);
      ctx.fillStyle = v("--then");
      ctx.fillText("Counter", xOf(counterM), head - 12);

      const yMid = (i: number) => head + rowH * (i + 0.5);
      const top = yMid(0) - laneH / 2;
      const bottom = yMid(SPEEDS.length - 1) + laneH / 2;

      SPEEDS.forEach((mph, i) => {
        const y = yMid(i);
        // Road, with a painted edge line along each side.
        ctx.fillStyle = v("--road");
        ctx.fillRect(xOf(0), y - laneH / 2, roadW, laneH);
        ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
        const edge = Math.max(2, laneH * 0.09);
        ctx.fillRect(xOf(0), y - laneH / 2 + edge, roadW, 1.25);
        ctx.fillRect(xOf(0), y + laneH / 2 - edge - 1.25, roadW, 1.25);
        // Cars, front bumper of car k at counterM + speed * (t - k * headway).
        ctx.save();
        ctx.beginPath();
        ctx.rect(xOf(0), y - laneH / 2, roadW, laneH);
        ctx.clip();
        const body = v("--now");
        const speed = mph * MPS_PER_MPH;
        const kMin = Math.ceil((t - (roadM + CAR_M - counterM) / speed) / headway);
        const kMax = Math.floor((t + counterM / speed) / headway);
        for (let k = kMin; k <= kMax; k++) {
          // The counter logs a car as its front crosses; drawn longer than life, it grows backwards.
          const front = counterM + speed * (t - k * headway);
          drawCar(ctx, xOf(front) - carW, y, carW, carH, body);
        }
        ctx.restore();
        // The road runs on past both ends: fade it into the page rather than cutting cars off at an edge.
        const page = v("--page");
        for (const [x0, x1] of [
          [xOf(0), xOf(0) + fadeW],
          [xOf(roadM), xOf(roadM) - fadeW],
        ]) {
          const g = ctx.createLinearGradient(x0, 0, x1, 0);
          g.addColorStop(0, page);
          g.addColorStop(1, `${page}00`);
          ctx.fillStyle = g;
          ctx.fillRect(Math.min(x0, x1), y - laneH / 2, fadeW, laneH);
        }

        // Labels
        ctx.textBaseline = "middle";
        // Speeds label the rows, axis-like; the values on the right are what the step reads.
        ctx.font = `500 ${compact ? 12 : 13}px system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.fillStyle = v("--text-secondary");
        ctx.fillText(`${mph} mph`, 0, y);
        ctx.textAlign = "center";
        ctx.font = `${f === "tally" ? 700 : 500} ${valuePx}px system-ui, sans-serif`;
        ctx.fillStyle = f === "tally" ? v("--gold-ink") : v("--text-primary");
        ctx.fillText(String(counted), width - right + colW / 2, y);
        const slow = i === SPEEDS.length - 1;
        ctx.font = `${f === "time" && slow ? 700 : 500} ${valuePx}px system-ui, sans-serif`;
        ctx.fillStyle = f === "time" && slow ? v("--gold-ink") : v("--text-primary");
        ctx.fillText(fmtTrip(mph), width - colW / 2, y);
      });

      // Counter line across all three lanes, thicker as a car crosses.
      ctx.strokeStyle = v("--then");
      ctx.lineWidth = flashing ? 3.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(xOf(counterM), top - 6);
      ctx.lineTo(xOf(counterM), bottom + 6);
      ctx.stroke();
    };

    if (prefersReducedMotion()) {
      tRef.current = headway * 0.5;
      draw();
      return;
    }
    draw();
    let raf = 0;
    let last = performance.now();
    const stopAt = active ? Infinity : last + FADE_OUT_MS;
    const tick = (now: number) => {
      if (now > stopAt) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      tRef.current = (tRef.current ?? 0) + dt * PACE;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [width, height, active]);

  return (
    <div ref={wrapRef} className="i70s-lanes">
      <canvas
        ref={canvasRef}
        style={{ width: `${width}px`, height: `${height}px` }}
        role="img"
        aria-label={`Three lanes at 60, 30 and 10 miles per hour, each passing ${LANE_FLOW.toLocaleString()} cars an hour through one counter: the counter logs the same number in all three, though the slow lane is packed and takes six times as long to cover ${TRIP_MI} miles.`}
      />
    </div>
  );
}
