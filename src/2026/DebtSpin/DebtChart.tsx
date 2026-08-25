import { useEffect, useRef, useState } from "react";
import { scaleLinear, line, curveLinear, max as d3max, min as d3min } from "d3";
import type {
  DebtSpinData,
  PathPoint,
  PanelRow,
  ChartMode,
  SpecEntry,
  Party,
} from "./types";

const PARTY_COLOR: Record<Party, string> = { R: "#c0392b", D: "#2f6fa8" };
const PARTY_COLOR_SOFT: Record<Party, string> = { R: "#e8b4ac", D: "#a9c4dc" };

function fmtT(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}$${Math.abs(v).toFixed(v !== 0 && Math.abs(v) < 1 ? 2 : 2)}T`;
}
function fmtTyr(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}$${Math.abs(v).toFixed(2)}T/yr`;
}
function fmtPp(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(1)}pp`;
}
function fmtPpyr(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(2)}pp/yr`;
}

export type PanelUnit = "T" | "Tyr" | "pp" | "ppyr";
const UNIT_FMT: Record<PanelUnit, (v: number) => string> = { T: fmtT, Tyr: fmtTyr, pp: fmtPp, ppyr: fmtPpyr };

export interface PanelSpec {
  title: string;
  rows: PanelRow[];
  unit: PanelUnit;
  badges: string[];
}

interface DebtChartProps {
  data: DebtSpinData;
  mode: ChartMode;
  trickLabel?: string;
  panels?: { left: PanelSpec; right: PanelSpec };
  showReceipts?: boolean;
}

type Margin = { top: number; right: number; bottom: number; left: number };

export default function DebtChart({ data, mode, trickLabel, panels, showReceipts }: DebtChartProps) {
  // Single, never-unmounted wrapper + svg host every chart mode. Swapping to a
  // different component's own wrapper div (rather than branching inside one
  // shared tree) previously left the ResizeObserver watching a detached node
  // -- width stuck at 0, charts invisible with structurally correct DOM.
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 700, height: 460 });

  useEffect(() => {
    const obs = new ResizeObserver((entries) => {
      const el = entries[0];
      if (el) {
        const w = Math.min(el.contentRect.width, 780);
        const h = Math.min(Math.max(w * 0.62, 340), 520);
        setDimensions({ width: w, height: h });
      }
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  const isMobile = dimensions.width < 480;
  const margin: Margin = isMobile
    ? { top: 34, right: 12, bottom: 28, left: 50 }
    : { top: 40, right: 30, bottom: 34, left: 70 };
  const innerWidth = dimensions.width - margin.left - margin.right;
  const innerHeight = dimensions.height - margin.top - margin.bottom;

  return (
    <div className="ds-chart-component" ref={containerRef}>
      {trickLabel && <div className="ds-trick-badge">{trickLabel}</div>}
      <svg width={dimensions.width} height={dimensions.height}>
        {mode === "singleLine" && (
          <UncutLineG debtLevel={data.debtLevel} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
        {mode === "twinPanels" && panels && (
          <TwinPanelsG left={panels.left} right={panels.right} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} showReceipts={!!showReceipts} />
        )}
        {mode === "crisisDuel" && (
          <CrisisDuelG data={data} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
        {mode === "specCurve" && (
          <SpecCurveG specs={data.specCurve.specs} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
        {mode === "trifecta" && (
          <TrifectaG data={data} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
        {mode === "crfb" && (
          <CrfbG data={data} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
        {mode === "interestBars" && (
          <InterestBarsG data={data} margin={margin} innerWidth={innerWidth} innerHeight={innerHeight} isMobile={isMobile} />
        )}
      </svg>
    </div>
  );
}

// ─── Beat 1: the uncut line ─────────────────────────────────────────────

function UncutLineG({
  debtLevel,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  debtLevel: PathPoint[];
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const xDomain: [number, number] = [d3min(debtLevel, (d) => d.fy) ?? 1970, d3max(debtLevel, (d) => d.fy) ?? 2026];
  const yMax = (d3max(debtLevel, (d) => d.value) ?? 1) * 1.08;
  const xScale = scaleLinear().domain(xDomain).range([0, innerWidth]);
  const yScale = scaleLinear().domain([0, yMax]).range([innerHeight, 0]);
  const lineGen = line<PathPoint>().x((d) => xScale(d.fy)).y((d) => yScale(d.value)).curve(curveLinear);
  const yTicks = yScale.ticks(isMobile ? 4 : 6);
  const xTicks = xScale.ticks(isMobile ? 4 : 7).filter((t) => Number.isInteger(t));
  const last = debtLevel[debtLevel.length - 1];
  const first = debtLevel[0];

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      {yTicks.map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line x1={0} x2={innerWidth} stroke={t === 0 ? "#999" : "#e4e4e0"} strokeWidth={t === 0 ? 1.2 : 1} strokeDasharray={t === 0 ? undefined : "3,3"} />
          <text x={-10} dy="0.32em" textAnchor="end" className="ds-axis-label">${t.toFixed(0)}T</text>
        </g>
      ))}
      {xTicks.map((t) => (
        <text key={t} x={xScale(t)} y={innerHeight + 22} textAnchor="middle" className="ds-axis-label">{t}</text>
      ))}
      <path d={lineGen(debtLevel) ?? undefined} fill="none" stroke="#555" strokeWidth={2.75} />
      <circle cx={xScale(first.fy)} cy={yScale(first.value)} r={4} fill="#fff" stroke="#555" strokeWidth={2} />
      <circle cx={xScale(last.fy)} cy={yScale(last.value)} r={5} fill="#555" />
      <text x={xScale(first.fy)} y={yScale(first.value) - 12} textAnchor="start" className="ds-term-label" fill="#555">
        {fmtT(first.value)}
      </text>
      <text x={xScale(last.fy) - (isMobile ? 4 : 0)} y={yScale(last.value) - 12} textAnchor="end" className="ds-term-label" fill="#555">
        {fmtT(last.value)}
      </text>
    </g>
  );
}

// ─── Beats 2-4, 6: twin reordering panels ───────────────────────────────

function TwinPanelsG({
  left,
  right,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
  showReceipts,
}: {
  left: PanelSpec;
  right: PanelSpec;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
  showReceipts: boolean;
}) {
  const gap = isMobile ? 14 : 28;
  const badgeH = showReceipts ? (isMobile ? 0 : 0) : 20;
  const receiptH = showReceipts ? left.badges.length * (isMobile ? 13 : 15) + 6 : 0;
  const panelW = (innerWidth - gap) / 2;
  const panelTop = badgeH + receiptH + 6;
  const panelH = innerHeight - panelTop;

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      <PanelHalf spec={left} x={0} width={panelW} top={panelTop} height={panelH} isMobile={isMobile} showReceipts={showReceipts} badgeTop={0} />
      <PanelHalf spec={right} x={panelW + gap} width={panelW} top={panelTop} height={panelH} isMobile={isMobile} showReceipts={showReceipts} badgeTop={0} />
      {!isMobile && (
        <line x1={panelW + gap / 2} x2={panelW + gap / 2} y1={0} y2={innerHeight} stroke="#e4e4e0" strokeDasharray="2,4" />
      )}
    </g>
  );
}

function PanelHalf({
  spec,
  x,
  width,
  top,
  height,
  isMobile,
  showReceipts,
  badgeTop,
}: {
  spec: PanelSpec;
  x: number;
  width: number;
  top: number;
  height: number;
  isMobile: boolean;
  showReceipts: boolean;
  badgeTop: number;
}) {
  const fmt = UNIT_FMT[spec.unit];
  const rows = spec.rows;
  const rowH = height / rows.length;
  const values = rows.map((r) => r.value);
  const domainMin = Math.min(0, d3min(values) ?? 0);
  const domainMax = Math.max(0, d3max(values) ?? 1);
  const pad = (domainMax - domainMin) * 0.18 || 1;

  // A fixed name gutter on the left keeps president names off the bars
  // entirely (no on-bar white text to clip against the SVG edge when a bar
  // starts near x=0) -- names sit in their own column; only the bar and its
  // value share the scaled area. A matching value gutter on the right
  // reserves room for the longest value label so it can't overflow past
  // this panel's width into the other panel (the bar for the largest value
  // in the domain otherwise runs edge-to-edge, pushing its label off the
  // panel entirely on narrow/mobile widths).
  const nameGutter = isMobile ? 46 : 62;
  const valueGutter = isMobile ? 42 : 54;
  const barAreaW = Math.max(10, width - nameGutter - valueGutter);
  const xScale = scaleLinear().domain([domainMin - (domainMin < 0 ? pad : 0), domainMax + pad]).range([0, barAreaW]);
  const zeroX = nameGutter + xScale(0);

  return (
    <g transform={`translate(${x},0)`}>
      <text x={width / 2} y={badgeTop - 22} textAnchor="middle" className="ds-panel-title">
        {spec.title}
      </text>
      {showReceipts ? (
        <g className="ds-receipt">
          {spec.badges.map((b, i) => (
            <text key={b} x={width / 2} y={badgeTop - 4 + i * (isMobile ? 12 : 15)} textAnchor="middle" className="ds-receipt-line">
              ✓ {b}
            </text>
          ))}
        </g>
      ) : spec.badges.length > 0 ? (
        <text x={width / 2} y={badgeTop - 4} textAnchor="middle" className="ds-receipt-line ds-receipt-active">
          {spec.badges[spec.badges.length - 1]}
        </text>
      ) : null}
      <g transform={`translate(0,${top})`}>
        <line x1={zeroX} x2={zeroX} y1={0} y2={height} stroke="#bbb" strokeWidth={1} />
        {rows.map((row, i) => {
          const y = i * rowH;
          const barY = y + rowH * 0.18;
          const barH = rowH * 0.64;
          const vx = nameGutter + xScale(row.value);
          const barX = Math.min(zeroX, vx);
          const barW = Math.max(1, Math.abs(vx - zeroX));
          const labelRight = row.value >= 0;
          return (
            <g key={row.name} className="ds-bar-row" transform={`translate(0,${y})`}>
              <text x={nameGutter - 6} y={barY + barH / 2} dy="0.32em" textAnchor="end" className="ds-bar-name-left">
                {row.name}
              </text>
              <rect
                x={barX}
                y={barY}
                width={barW}
                height={barH}
                fill={PARTY_COLOR[row.party]}
                rx={2}
                className="ds-bar-rect"
              />
              <text
                x={labelRight ? barX + barW + 4 : barX - 4}
                y={barY + barH / 2}
                dy="0.32em"
                textAnchor={labelRight ? "start" : "end"}
                className="ds-bar-value"
                fill={PARTY_COLOR[row.party]}
              >
                {fmt(row.value)}
              </text>
            </g>
          );
        })}
      </g>
    </g>
  );
}

// ─── Beat 5: crisis-years duel ──────────────────────────────────────────

function CrisisDuelG({
  data,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  data: DebtSpinData;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const trump = data.crisisDuel["Trump"];
  const biden = data.crisisDuel["Biden"];
  const groups: { label: string; party: Party; incl: number; excl: number }[] = [
    { label: "Trump (whole term)", party: "R", incl: trump.wholeIncludeT, excl: trump.wholeExcludeT },
    { label: "Biden (whole term)", party: "D", incl: biden.wholeIncludeT, excl: biden.wholeExcludeT },
    { label: "Trump (per year)", party: "R", incl: trump.perYearIncludeT, excl: trump.perYearExcludeT },
    { label: "Biden (per year)", party: "D", incl: biden.perYearIncludeT, excl: biden.perYearExcludeT },
  ];
  const maxV = (d3max(groups.flatMap((g) => [g.incl, g.excl])) ?? 1) * 1.15;
  const yScale = scaleLinear().domain([0, maxV]).range([innerHeight, 0]);
  const groupW = innerWidth / groups.length;
  const barW = Math.min(isMobile ? 26 : 40, groupW * 0.32);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      {yScale.ticks(isMobile ? 4 : 5).map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line x1={0} x2={innerWidth} stroke={t === 0 ? "#999" : "#e4e4e0"} strokeWidth={t === 0 ? 1.2 : 1} strokeDasharray={t === 0 ? undefined : "3,3"} />
          <text x={-8} dy="0.32em" textAnchor="end" className="ds-axis-label">${t.toFixed(0)}T</text>
        </g>
      ))}
      {groups.map((g, i) => {
        const cx = i * groupW + groupW / 2;
        const inclX = cx - barW - 3;
        const exclX = cx + 3;
        return (
          <g key={g.label}>
            <rect x={inclX} y={yScale(g.incl)} width={barW} height={innerHeight - yScale(g.incl)} fill={PARTY_COLOR[g.party]} rx={2} />
            <rect x={exclX} y={yScale(g.excl)} width={barW} height={innerHeight - yScale(g.excl)} fill={PARTY_COLOR_SOFT[g.party]} rx={2} />
            <text x={inclX + barW / 2} y={yScale(g.incl) - 6} textAnchor="middle" className="ds-bar-value-dark">{g.incl.toFixed(2)}</text>
            <text x={exclX + barW / 2} y={yScale(g.excl) - 6} textAnchor="middle" className="ds-bar-value-dark">{g.excl.toFixed(2)}</text>
            <text x={cx} y={innerHeight + (isMobile ? 16 : 20)} textAnchor="middle" className="ds-axis-label">
              {isMobile ? g.label.replace(" (whole term)", "").replace(" (per year)", "/yr") : g.label}
            </text>
          </g>
        );
      })}
      {/* Right-aligned inline-bullet legend, anchored to innerWidth so it can
          never overflow this chart's own bounds regardless of viewport --
          and kept at a small positive y (inside the normal plot area, below
          where the on-page trick-badge pill sits) rather than stacked above
          the axis, which collided with that badge on narrow screens. */}
      <text x={innerWidth} y={6} textAnchor="end" className="ds-axis-label">
        <tspan fill="#888">■ </tspan>included
      </text>
      <text x={innerWidth} y={20} textAnchor="end" className="ds-axis-label">
        <tspan fill="#ccc">■ </tspan>excluded
      </text>
    </g>
  );
}

// ─── Beat 7: specification curve ────────────────────────────────────────

// Row labels are deliberately one short word -- the copy text spells out
// what each fork means, and this matrix only needs to be scannable at a
// glance. A longer label here would clip against the SVG's left edge inside
// the chart's fixed margin.
const DIM_LABELS: [key: keyof Pick<SpecEntry, "turn" | "fy" | "metric" | "crisis">, label: string, aVal: string][] = [
  ["turn", "Turn", "whole"],
  ["fy", "FY", "standard"],
  ["metric", "Metric", "nominal"],
  ["crisis", "Crisis", "include"],
];

function SpecCurveG({
  specs,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  specs: SpecEntry[];
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const matrixH = isMobile ? 90 : 110;
  const curveH = innerHeight - matrixH - 16;
  const xScale = scaleLinear().domain([0, specs.length - 1]).range([18, innerWidth - 18]);
  const yMax = d3max(specs, (s) => s.z) ?? 1;
  const yMin = d3min(specs, (s) => s.z) ?? -1;
  const yScale = scaleLinear().domain([yMin - 0.2, yMax + 0.2]).range([curveH, 0]);
  const dotR = isMobile ? 4 : 5;

  const lineGen = line<SpecEntry>()
    .x((_d, i) => xScale(i))
    .y((d) => yScale(d.z))
    .curve(curveLinear);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      <text x={innerWidth / 2} y={-18} textAnchor="middle" className="ds-panel-title" fill="#444">
        16 specifications, sorted
      </text>
      <line x1={0} x2={innerWidth} y1={yScale(0)} y2={yScale(0)} stroke="#bbb" strokeDasharray="2,4" />
      <path d={lineGen(specs) ?? undefined} fill="none" stroke="#999" strokeWidth={1.25} />
      {specs.map((s, i) => (
        <g key={i}>
          <circle cx={xScale(i)} cy={yScale(s.z)} r={dotR} fill={PARTY_COLOR[s.worstParty]}>
            <title>{`${s.worst} is worst under this spec (${s.value.toFixed(2)})`}</title>
          </circle>
        </g>
      ))}
      <text x={0} y={-2} className="ds-axis-label">← less of an outlier</text>
      <text x={innerWidth} y={-2} textAnchor="end" className="ds-axis-label">bigger outlier →</text>

      <g transform={`translate(0,${curveH + 16})`}>
        {DIM_LABELS.map(([key, label, aVal], rowI) => {
          const rowY = rowI * (matrixH / 4);
          return (
            <g key={key} transform={`translate(0,${rowY})`}>
              <text x={-6} y={matrixH / 8} textAnchor="end" dy="0.32em" className="ds-matrix-label">
                {label}
              </text>
              {specs.map((s, i) => {
                const isA = s[key] === aVal;
                return (
                  <circle
                    key={i}
                    cx={xScale(i)}
                    cy={matrixH / 8 + (isA ? -matrixH / 24 : matrixH / 24)}
                    r={2.4}
                    fill={isA ? "#555" : "#ccc"}
                  />
                );
              })}
            </g>
          );
        })}
      </g>
    </g>
  );
}

// ─── Beat 8: trifecta ────────────────────────────────────────────────────

function TrifectaG({
  data,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  data: DebtSpinData;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const { d, r, dExCrisis, rExCrisis } = data.trifecta;
  const groups: { label: string; d: number; r: number }[] = [
    { label: "Raw $/yr", d: d.perYearT ?? 0, r: r.perYearT ?? 0 },
    { label: "Ex-crisis $/yr", d: dExCrisis.perYearT ?? 0, r: rExCrisis.perYearT ?? 0 },
    { label: "pp GDP/yr", d: d.pctGdpPerYr ?? 0, r: r.pctGdpPerYr ?? 0 },
  ];
  const maxV = d3max(groups.flatMap((g) => [g.d, g.r])) ?? 1;
  const yScale = scaleLinear().domain([0, maxV * 1.2]).range([innerHeight, 0]);
  const groupW = innerWidth / groups.length;
  const barW = Math.min(isMobile ? 34 : 50, groupW * 0.3);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      <text x={innerWidth / 2} y={-16} textAnchor="middle" className="ds-panel-title" fill="#444">
        D trifecta ({d.n} yrs) vs. R trifecta ({r.n} yrs)
      </text>
      {yScale.ticks(isMobile ? 4 : 5).map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line x1={0} x2={innerWidth} stroke={t === 0 ? "#999" : "#e4e4e0"} strokeWidth={t === 0 ? 1.2 : 1} strokeDasharray={t === 0 ? undefined : "3,3"} />
        </g>
      ))}
      {groups.map((g, i) => {
        const cx = i * groupW + groupW / 2;
        const dX = cx - barW - 3;
        const rX = cx + 3;
        return (
          <g key={g.label}>
            <rect x={dX} y={yScale(Math.max(0, g.d))} width={barW} height={Math.abs(yScale(g.d) - yScale(0))} fill={PARTY_COLOR.D} rx={2} />
            <rect x={rX} y={yScale(Math.max(0, g.r))} width={barW} height={Math.abs(yScale(g.r) - yScale(0))} fill={PARTY_COLOR.R} rx={2} />
            <text x={dX + barW / 2} y={yScale(g.d) - 6} textAnchor="middle" className="ds-bar-value-dark">{g.d.toFixed(2)}</text>
            <text x={rX + barW / 2} y={yScale(g.r) - 6} textAnchor="middle" className="ds-bar-value-dark">{g.r.toFixed(2)}</text>
            <text x={cx} y={innerHeight + 20} textAnchor="middle" className="ds-axis-label">{g.label}</text>
          </g>
        );
      })}
    </g>
  );
}

// ─── Beat 9: CRFB net ten-year debt ──────────────────────────────────────

function CrfbG({
  data,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  data: DebtSpinData;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const { trump, biden } = data.crfb;
  const groups: { label: string; trump: number; biden: number }[] = [
    { label: "Full-term net", trump: trump.netTenYearT, biden: biden.netTenYearT },
    { label: "Ex-pandemic gross", trump: trump.exPandemicGrossT, biden: biden.exPandemicGrossT },
    { label: "Ex-pandemic net", trump: trump.exPandemicNetT, biden: biden.exPandemicNetT },
  ];
  const maxV = (d3max(groups.flatMap((g) => [g.trump, g.biden])) ?? 1) * 1.2;
  const yScale = scaleLinear().domain([0, maxV]).range([innerHeight, 0]);
  const groupW = innerWidth / groups.length;
  const barW = Math.min(isMobile ? 34 : 50, groupW * 0.3);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      <text x={innerWidth / 2} y={-16} textAnchor="middle" className="ds-panel-title" fill="#444">
        CRFB: ten-year debt cost of legislation signed
      </text>
      {yScale.ticks(isMobile ? 4 : 5).map((t) => (
        <g key={t} transform={`translate(0,${yScale(t)})`}>
          <line x1={0} x2={innerWidth} stroke={t === 0 ? "#999" : "#e4e4e0"} strokeWidth={t === 0 ? 1.2 : 1} strokeDasharray={t === 0 ? undefined : "3,3"} />
          <text x={-8} dy="0.32em" textAnchor="end" className="ds-axis-label">${t.toFixed(0)}T</text>
        </g>
      ))}
      {groups.map((g, i) => {
        const cx = i * groupW + groupW / 2;
        const tX = cx - barW - 3;
        const bX = cx + 3;
        return (
          <g key={g.label}>
            <rect x={tX} y={yScale(g.trump)} width={barW} height={innerHeight - yScale(g.trump)} fill={PARTY_COLOR.R} rx={2} />
            <rect x={bX} y={yScale(g.biden)} width={barW} height={innerHeight - yScale(g.biden)} fill={PARTY_COLOR.D} rx={2} />
            <text x={tX + barW / 2} y={yScale(g.trump) - 6} textAnchor="middle" className="ds-bar-value-dark">${g.trump.toFixed(1)}T</text>
            <text x={bX + barW / 2} y={yScale(g.biden) - 6} textAnchor="middle" className="ds-bar-value-dark">${g.biden.toFixed(1)}T</text>
            <text x={cx} y={innerHeight + 20} textAnchor="middle" className="ds-axis-label">{g.label}</text>
          </g>
        );
      })}
    </g>
  );
}

// ─── Beat 10: interest on inherited debt ─────────────────────────────────

function InterestBarsG({
  data,
  margin,
  innerWidth,
  innerHeight,
  isMobile,
}: {
  data: DebtSpinData;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  isMobile: boolean;
}) {
  const rows = data.interestInherited;
  const rowH = innerHeight / rows.length;
  const xScale = scaleLinear().domain([0, (d3max(rows, (r) => r.sharePct) ?? 1) * 1.1]).range([0, innerWidth - (isMobile ? 60 : 90)]);

  return (
    <g transform={`translate(${margin.left},${margin.top})`}>
      <text x={innerWidth / 2} y={-16} textAnchor="middle" className="ds-panel-title" fill="#444">
        Share of each term's debt growth that was just interest
      </text>
      {rows.map((row, i) => {
        const y = i * rowH;
        const barY = y + rowH * 0.2;
        const barH = rowH * 0.6;
        const w = xScale(row.sharePct);
        return (
          <g key={row.name} transform={`translate(0,${y})`}>
            <text x={0} y={barY + barH / 2} dy="0.32em" className="ds-bar-name-left">{row.name}</text>
            <rect x={isMobile ? 60 : 90} y={barY} width={w} height={barH} fill={PARTY_COLOR[row.party]} rx={2} />
            <text x={(isMobile ? 60 : 90) + w + 5} y={barY + barH / 2} dy="0.32em" className="ds-bar-value" fill={PARTY_COLOR[row.party]}>
              {row.sharePct.toFixed(0)}%
            </text>
          </g>
        );
      })}
    </g>
  );
}
