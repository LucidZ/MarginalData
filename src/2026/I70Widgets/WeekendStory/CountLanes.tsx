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

/** About what one tunnel lane carries on a winter weekend: CDOT's capacity for the two lanes, halved. */
const tunnelLane = () => {
  const caps = (["wb", "eb"] as const).map((d) => thresholdsFor("tunnel", d)?.cap.lo ?? 2400);
  return Math.round(Math.min(...caps) / 2 / 100) * 100;
};
export const LANE_FLOW = tunnelLane();

const fmtTrip = (mph: number) => {
  const min = Math.round((TRIP_MI / mph) * 60);
  return min >= 60 && min % 60 === 0 ? `${min / 60} hr` : `${min} min`;
};

export type LanesFocus = "count" | "tally" | "time";

interface Props {
  focus: LanesFocus;
  height: number;
}

export default function CountLanes({ focus, height }: Props) {
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The tally starts when the aside comes into view and runs on across its steps.
  const tRef = useRef<number | null>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || width <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const compact = width < 560;
    const headway = 3600 / LANE_FLOW;
    const roadM = compact ? 110 : 190;
    const counterM = roadM * 0.62;
    const left = compact ? 50 : 70;
    const colW = compact ? 50 : 84;
    const right = colW * 2;
    const roadW = width - left - right;
    const pxPerM = roadW / roadM;
    const xOf = (m: number) => left + m * pxPerM;
    // Rows at a fixed pitch, the block centred in the chart's height.
    const rowH = Math.min((height - 52) / SPEEDS.length, compact ? 64 : 80);
    const head = (height - rowH * SPEEDS.length) / 2 + 8;
    const laneH = Math.min(compact ? 26 : 34, rowH * 0.5);
    const carW = CAR_M * pxPerM;
    const carH = Math.max(6, Math.min(carW * 0.7, laneH * 0.5));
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
        // Road
        ctx.fillStyle = v("--road");
        ctx.fillRect(xOf(0), y - laneH / 2, roadW, laneH);
        // Cars, front bumper of car k at counterM + speed * (t - k * headway).
        ctx.save();
        ctx.beginPath();
        ctx.rect(xOf(0), y - laneH / 2, roadW, laneH);
        ctx.clip();
        ctx.fillStyle = v("--now");
        const speed = mph * MPS_PER_MPH;
        const kMin = Math.ceil((t - (roadM + CAR_M - counterM) / speed) / headway);
        const kMax = Math.floor((t + counterM / speed) / headway);
        for (let k = kMin; k <= kMax; k++) {
          const front = counterM + speed * (t - k * headway);
          ctx.beginPath();
          ctx.roundRect(xOf(front) - carW, y - carH / 2, carW, carH, Math.min(3, carH / 3));
          ctx.fill();
        }
        ctx.restore();

        // Labels
        ctx.textBaseline = "middle";
        ctx.font = `600 ${compact ? 12 : 14}px system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.fillStyle = v("--text-primary");
        ctx.fillText(`${mph} mph`, 0, y);
        ctx.textAlign = "center";
        ctx.font = `${f === "tally" ? 600 : 400} ${compact ? 13 : 15}px system-ui, sans-serif`;
        ctx.fillStyle = f === "tally" ? v("--gold-ink") : v("--text-secondary");
        ctx.fillText(String(counted), width - right + colW / 2, y);
        const slow = i === SPEEDS.length - 1;
        ctx.font = `${f === "time" && slow ? 600 : 400} ${compact ? 13 : 15}px system-ui, sans-serif`;
        ctx.fillStyle = f === "time" ? (slow ? v("--gold-ink") : v("--text-primary")) : v("--text-secondary");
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
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      tRef.current = (tRef.current ?? 0) + dt * PACE;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [width, height]);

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
