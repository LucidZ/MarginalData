import { useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear, scaleBand, line, curveLinear, max as d3max, min as d3min } from "d3";
import type { Term, Metric, Scope, PathPoint } from "./types";

interface DebtChartProps {
  terms: Term[];
  metric: Metric;
  scope: Scope;
  trickLabel?: string;
}

const PARTY_COLOR: Record<"R" | "D", string> = {
  R: "#c0392b",
  D: "#2f6fa8",
};

function fmtNominal(v: number): string {
  // v is in $B; chart wants $T
  const t = v / 1000;
  const sign = t > 0 ? "+" : t < 0 ? "−" : "";
  return `${sign}$${Math.abs(t).toFixed(t !== 0 && Math.abs(t) < 1 ? 1 : 0)}T`;
}

function fmtGdp(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(0)}pp`;
}

type Margin = { top: number; right: number; bottom: number; left: number };

export default function DebtChart({ terms, metric, scope, trickLabel }: DebtChartProps) {
  // A single, never-unmounted wrapper div holds the ResizeObserver target. Keeping
  // one host element across every metric/scope combo (rather than branching to a
  // different component's own wrapper div) matters: if the observed node were ever
  // swapped out, the observer would silently stop reporting real dimensions.
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 700, height: 440 });

  useEffect(() => {
    const obs = new ResizeObserver((entries) => {
      const el = entries[0];
      if (el) {
        const w = Math.min(el.contentRect.width, 760);
        const h = Math.min(Math.max(w * 0.6, 320), 480);
        setDimensions({ width: w, height: h });
      }
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  const isMobile = dimensions.width < 480;
  const margin: Margin = isMobile
    ? { top: 32, right: 16, bottom: 30, left: 54 }
    : { top: 40, right: 40, bottom: 36, left: 74 };
  const innerWidth = dimensions.width - margin.left - margin.right;
  const innerHeight = dimensions.height - margin.top - margin.bottom;

  const filtered = useMemo(
    () => (scope === "duel" ? terms.filter((t) => t.name === "Trump" || t.name === "Biden") : terms),
    [terms, scope]
  );

  return (
    <div className="ds-chart-component" ref={containerRef}>
      {trickLabel && <div className="ds-trick-badge">{trickLabel}</div>}
      <svg width={dimensions.width} height={dimensions.height}>
        {metric === "annualized" ? (
          <AnnualizedBarsSvg terms={filtered} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        ) : (
          <TermLinesSvg terms={filtered} metric={metric} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
      </svg>
    </div>
  );
}

function TermLinesSvg({
  terms,
  metric,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  terms: Term[];
  metric: Metric;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const pathKey: "nominalPath" | "gdpPath" = metric === "gdp" ? "gdpPath" : "nominalPath";
  const fmt = metric === "gdp" ? fmtGdp : fmtNominal;

  const allPoints = terms.flatMap((t) => t[pathKey]);
  const xDomain: [number, number] = [
    d3min(allPoints, (p) => p.fy) ?? 1969,
    d3max(allPoints, (p) => p.fy) ?? 2026,
  ];
  const yMax = d3max(allPoints, (p) => p.value) ?? 1;
  const yMin = Math.min(0, d3min(allPoints, (p) => p.value) ?? 0);
  const pad = (yMax - yMin) * 0.12 || 1;
  const yDomain: [number, number] = [yMin - (yMin < 0 ? pad : 0), yMax + pad];

  const xScale = scaleLinear().domain(xDomain).range([0, innerWidth]);
  const yScale = scaleLinear().domain(yDomain).range([innerHeight, 0]);

  const lineGen = line<PathPoint>()
    .x((d) => xScale(d.fy))
    .y((d) => yScale(d.value))
    .curve(curveLinear);

  const yTicks = yScale.ticks(isMobile ? 4 : 6);
  const xTicks = xScale.ticks(isMobile ? 4 : 8).filter((t) => Number.isInteger(t));

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      {yTicks.map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line
            x1={0}
            x2={innerWidth}
            stroke={t === 0 ? "#999" : "#e4e4e0"}
            strokeWidth={t === 0 ? 1.2 : 1}
            strokeDasharray={t === 0 ? undefined : "3,3"}
          />
          <text x={-10} dy="0.32em" textAnchor="end" className="ds-axis-label">
            {fmt(t)}
          </text>
        </g>
      ))}

      {xTicks.map((t) => (
        <text key={t} x={xScale(t)} y={innerHeight + 22} textAnchor="middle" className="ds-axis-label">
          {t}
        </text>
      ))}

      {terms.map((term) => {
        const pts = term[pathKey];
        if (pts.length === 0) return null;
        const color = PARTY_COLOR[term.party];
        const last = pts[pts.length - 1];
        const first = pts[0];
        return (
          <g key={term.name}>
            <path d={lineGen(pts) ?? undefined} fill="none" stroke={color} strokeWidth={2.5} />
            <circle cx={xScale(first.fy)} cy={yScale(first.value)} r={4} fill="#fff" stroke={color} strokeWidth={2} />
            <circle cx={xScale(last.fy)} cy={yScale(last.value)} r={5} fill={color} stroke={color} />
            <text
              x={xScale(last.fy)}
              y={yScale(last.value) - 12}
              textAnchor={xScale(last.fy) > innerWidth - 50 ? "end" : "middle"}
              className="ds-term-label"
              fill={color}
            >
              {term.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function AnnualizedBarsSvg({
  terms,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  terms: Term[];
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const ordered = [...terms].sort((a, b) => a.fyStart - b.fyStart);
  const values = ordered.map((t) => t.annualizedT ?? 0);
  const yMax = (d3max(values) ?? 1) * 1.2;

  const xScale = scaleBand<string>()
    .domain(ordered.map((t) => t.name))
    .range([0, innerWidth])
    .padding(0.35);
  const yScale = scaleLinear().domain([0, yMax]).range([innerHeight, 0]);
  const yTicks = yScale.ticks(isMobile ? 4 : 5);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      {yTicks.map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line
            x1={0}
            x2={innerWidth}
            stroke={t === 0 ? "#999" : "#e4e4e0"}
            strokeWidth={t === 0 ? 1.2 : 1}
            strokeDasharray={t === 0 ? undefined : "3,3"}
          />
          <text x={-10} dy="0.32em" textAnchor="end" className="ds-axis-label">
            ${t.toFixed(1)}T
          </text>
        </g>
      ))}
      {ordered.map((t) => {
        const v = t.annualizedT ?? 0;
        const bw = xScale.bandwidth();
        const bx = xScale(t.name) ?? 0;
        const by = yScale(v);
        const color = PARTY_COLOR[t.party];
        return (
          <g key={t.name}>
            <rect x={bx} y={by} width={bw} height={innerHeight - by} fill={color} rx={3} />
            <text x={bx + bw / 2} y={by - 10} textAnchor="middle" className="ds-term-label" fill={color}>
              ${v.toFixed(2)}T/yr
            </text>
            <text x={bx + bw / 2} y={innerHeight + 20} textAnchor="middle" className="ds-axis-label">
              {t.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}
