import { useEffect, useMemo, useState } from "react";
import { pct } from "./data";
import { hueOrder } from "./PaletteSection";
import { Seg } from "./Stage";

// Built by scripts/render-flag-colors.mjs + generate_flag_colors_data.py from scripts/flag_colors_history.json.
const HISTORY_URL = "/data/flag-colors/history.json";
const imgUrl = (id: string) => `/data/flag-colors/history/${id}.webp`;

interface Drawing {
  id: string;
  year: string;
  title: string;
  note: string;
  file: string;
  credit: string;
  license: string;
  licenseUrl?: string;
  aspect: number;
  palette: [string, number][];
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`;

function Row({ r, stripes }: { r: Drawing; stripes: "equal" | "area" }) {
  const order = useMemo(() => hueOrder(r.palette), [r.palette]);
  const [hover, setHover] = useState<number | null>(null);
  const n = r.palette.length;
  return (
    <li className="flc-hist-row">
      <div className="flc-hist-year">{r.year}</div>
      <div className="flc-hist-flag">
        <img src={imgUrl(r.id)} alt={`${r.title} (${r.year})`} style={{ aspectRatio: `${r.aspect}` }} />
      </div>
      <div className="flc-hist-pal">
        <div className="flc-hist-bar" onMouseLeave={() => setHover(null)}>
          {order.map((i) => {
            const [h, s] = r.palette[i];
            return (
              <span
                key={h}
                style={{ background: h, flexGrow: stripes === "equal" ? 1 : s }}
                className={hover === i ? "on" : undefined}
                onMouseEnter={() => setHover(i)}
                title={`${h}  ${pct(s, s < 0.1 ? 1 : 0)}`}
              />
            );
          })}
        </div>
        <p className="flc-hist-read">
          {hover !== null ? (
            <>
              <i style={{ background: r.palette[hover][0] }} />
              <code>{r.palette[hover][0]}</code> {pct(r.palette[hover][1], r.palette[hover][1] < 0.1 ? 1 : 0)} of the flag
            </>
          ) : (
            <>
              {n} {n === 1 ? "color" : "colors"}
            </>
          )}
        </p>
      </div>
      <div className="flc-hist-text">
        <b>{r.title}.</b> {r.note}
      </div>
    </li>
  );
}

export default function HistorySection() {
  const [rows, setRows] = useState<Drawing[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [stripes, setStripes] = useState<"equal" | "area">("equal");

  useEffect(() => {
    let live = true;
    fetch(HISTORY_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Drawing[]>;
      })
      .then(
        (d) => live && setRows(d),
        () => live && setFailed(true)
      );
    return () => {
      live = false;
    };
  }, []);

  if (failed) return <p className="flc-empty">Could not load the San Marino drawings.</p>;
  if (!rows) return <p className="flc-loading">Loading…</p>;
  return (
    <div className="flc-hist">
      <div className="flc-under">
        <span>Each flag's colors as stripes, sorted by hue. Hover a stripe for its value.</span>
        <Seg
          label="Stripe width"
          value={stripes}
          onChange={setStripes}
          options={[
            ["equal", "Equal"],
            ["area", "By area"],
          ]}
        />
      </div>
      <ol className="flc-hist-list">
        {rows.map((r) => (
          <Row key={r.id} r={r} stripes={stripes} />
        ))}
      </ol>
      <p className="flc-small">
        Drawings from Wikimedia Commons:{" "}
        {rows.map((r, i) => (
          <span key={r.id}>
            <a href={commons(r.file)} target="_blank" rel="noreferrer">
              {r.year}
              {r.id.endsWith("malagola") ? " (Malagola)" : r.id.endsWith("casali") ? " (Casali)" : ""}
            </a>{" "}
            by {r.credit},{" "}
            {r.licenseUrl ? (
              <a href={r.licenseUrl} target="_blank" rel="noreferrer">
                {r.license}
              </a>
            ) : (
              r.license.toLowerCase()
            )}
            {i < rows.length - 1 ? "; " : "."}
          </span>
        ))}{" "}
        Palettes are read the same way as the national flags above.
      </p>
    </div>
  );
}
