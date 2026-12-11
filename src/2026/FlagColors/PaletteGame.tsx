import { useEffect, useMemo, useState } from "react";
import { fullUrl, type FlagData } from "./data";
import { Stripes, familySet, paletteDist, type Widths } from "./PaletteGrid";
import { Seg, Thumb } from "./Stage";

const ROUND = 10;
// Below this the clue barely tells two flags apart (near-identical colors in
// about the same amounts: Chad and Romania, Mali and Guinea), so they never
// meet as choices.
const TOO_CLOSE = 25;

const shuffle = <T,>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

// The look of a clue: exact colors (paletteDist) plus how the area splits
// across the seven families, so same-colored flags with different
// proportions still count as different.
function clueDist(d: FlagData, a: number, b: number) {
  const fa = d.flags[a];
  const fb = d.flags[b];
  const l1 = fa.share.reduce((s, v, j) => s + Math.abs(v - fb.share[j]), 0);
  return paletteDist(fa, fb) + 50 * l1;
}

// Three wrong answers that look like the right one: flags with the same color
// set first, then the nearest palettes, drawn at random from the six closest.
function choicesFor(d: FlagData, t: number): number[] {
  const set = familySet(d.flags[t]).join("-");
  const pool = d.flags
    .map((_, i) => i)
    .filter((i) => i !== t)
    .map((i) => ({ i, same: familySet(d.flags[i]).join("-") === set, dist: clueDist(d, t, i) }))
    .filter((c) => c.dist >= TOO_CLOSE)
    .sort((a, b) => Number(b.same) - Number(a.same) || a.dist - b.dist)
    .slice(0, 6);
  const picked: number[] = [];
  for (const c of shuffle(pool)) {
    if (picked.every((p) => clueDist(d, p, c.i) >= TOO_CLOSE)) picked.push(c.i);
    if (picked.length === 3) break;
  }
  return shuffle([t, ...picked]);
}

function newRound(d: FlagData) {
  const targets = shuffle(d.flags.map((_, i) => i)).slice(0, ROUND);
  return targets.map((t) => ({ t, choices: choicesFor(d, t) }));
}

export default function PaletteGame({ d }: { d: FlagData }) {
  const [round, setRound] = useState(() => newRound(d));
  const [q, setQ] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [widths, setWidths] = useState<Widths>("area");
  const done = q >= ROUND;
  const cur = round[Math.min(q, ROUND - 1)];
  const answered = answers.length > q;
  const mine = answers[q];
  const score = useMemo(() => answers.filter((a, k) => a === round[k].t).length, [answers, round]);
  const f = d.flags[cur.t];

  const answer = (i: number) => !answered && !done && setAnswers((a) => [...a, i]);
  const next = () => setQ((v) => v + 1);
  const restart = () => {
    setRound(newRound(d));
    setQ(0);
    setAnswers([]);
  };

  // Keys 1-4 answer, Enter or the right arrow moves on.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA")) return;
      if (!document.querySelector(".flc-game:hover, .flc-game:focus-within")) return;
      if (!answered && /^[1-4]$/.test(e.key)) answer(cur.choices[+e.key - 1]);
      else if (answered && (e.key === "Enter" || e.key === "ArrowRight")) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (done) {
    return (
      <div className="flc-game">
        <p className="flc-game-score">
          You named <b>{score}</b> of {ROUND}.{" "}
          {score === ROUND ? "Every one." : score >= 7 ? "Sharp eyes." : score >= 4 ? "Not bad: a lot of flags share their colors." : "These are hard: a lot of flags share their colors."}
        </p>
        <ol className="flc-game-recap">
          {round.map(({ t }, k) => (
            <li key={k} className={answers[k] === t ? "is-right" : "is-wrong"}>
              <Stripes f={d.flags[t]} widths={widths} className="flc-pstripes" />
              <Thumb d={d} i={t} tw={54} />
              <span>
                <b>{d.flags[t].name}</b>
                {answers[k] !== t && <> (you said {d.flags[answers[k]].name})</>}
              </span>
              <span className="flc-game-mark" aria-label={answers[k] === t ? "right" : "wrong"}>
                {answers[k] === t ? "✓" : "✗"}
              </span>
            </li>
          ))}
        </ol>
        <button className="flc-btn is-primary" onClick={restart}>
          Play again
        </button>
      </div>
    );
  }

  return (
    <div className="flc-game">
      <div className="flc-game-top">
        <span>
          Flag {q + 1} of {ROUND} · {score} right
        </span>
        <Seg
          label="Clue"
          value={widths}
          onChange={setWidths}
          options={[
            ["area", "Stripes by area"],
            ["equal", "Equal stripes (harder)"],
          ]}
        />
      </div>
      <div className="flc-game-stage">
        <figure>
          <Stripes f={f} widths={widths} className="flc-pstripes flc-game-clue" />
          <figcaption>
            {f.palette.length} {f.palette.length === 1 ? "color" : "colors"}, sorted by hue
          </figcaption>
        </figure>
        <figure className={answered ? "flc-game-reveal is-on" : "flc-game-reveal"}>
          {answered ? <img src={fullUrl(f.code)} alt={`Flag of ${f.name}`} /> : <span aria-hidden="true">?</span>}
          <figcaption>{answered ? f.name : "Whose flag?"}</figcaption>
        </figure>
      </div>
      <div className="flc-game-choices">
        {cur.choices.map((i, k) => {
          const right = i === cur.t;
          const cls = ["flc-game-choice", answered && right && "is-right", answered && i === mine && !right && "is-wrong"].filter(Boolean).join(" ");
          return (
            <button key={i} className={cls} onClick={() => answer(i)} disabled={answered && !right && i !== mine} aria-disabled={answered}>
              <span className="flc-game-key">{k + 1}</span>
              {answered && <Thumb d={d} i={i} tw={36} />}
              <span className="flc-game-name">{d.flags[i].name}</span>
              {answered && (right || i === mine) && <span className="flc-game-mark">{right ? "✓" : "✗"}</span>}
            </button>
          );
        })}
      </div>
      <div className="flc-game-foot" aria-live="polite">
        {answered ? (
          <>
            <span>{mine === cur.t ? "Right." : `It's ${f.name}.`}</span>
            <button className="flc-btn is-primary" onClick={next} autoFocus>
              {q + 1 < ROUND ? "Next flag →" : "See your score"}
            </button>
          </>
        ) : (
          <span className="flc-mute">Pick a name, or press 1–4.</span>
        )}
      </div>
    </div>
  );
}
