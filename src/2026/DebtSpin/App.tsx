import { useEffect, useState } from "react";
import DebtChart from "./DebtChart";
import { useJsonData } from "../../hooks/useJsonData";
import type { DebtSpinData, Metric, Scope, Term } from "./types";
import "./App.css";

interface StepConfig {
  headline: string;
  body: React.ReactNode;
  metric: Metric | "table";
  scope: Scope;
  trickLabel?: string;
}

const STORY_STEPS: StepConfig[] = [
  {
    metric: "nominal",
    scope: "all",
    headline: "You've probably seen a chart like this",
    body: (
      <>
        <p>
          Debt added under each president, in raw dollars, red for Republican
          and blue for Democrat. It's one of the most-shared charts in
          American politics — and versions of it get posted by both sides,
          each one certain it proves the other party is worse.
        </p>
        <p>
          Every number here is real, from the U.S. Treasury. The years are
          attributed the way the original chart attributes them: a
          president is credited with every fiscal year starting with the one
          ending in their inauguration year.
        </p>
      </>
    ),
  },
  {
    metric: "nominal",
    scope: "all",
    headline: "But even the 'neutral' chart is already a choice",
    body: (
      <>
        <p>
          That fiscal-year rule already moves debt between administrations —
          a president's first attributed year is usually a budget the{" "}
          <em>previous</em> Congress and president wrote. Nobody labels that
          on the chart. It's just baked in.
        </p>
        <p>
          Let's zoom into the argument people are actually having right now —
          Trump's first term against Biden's — and watch the same real
          numbers get spun both directions.
        </p>
      </>
    ),
  },
  {
    metric: "nominal",
    scope: "duel",
    trickLabel: "🔴 Trick #1 — raw dollar totals",
    headline: "By the number everyone quotes",
    body: (
      <>
        <p>
          Biden's term added <strong>$8.52 trillion</strong>. Trump's first
          term added <strong>$7.37 trillion</strong>. Full stop, that's the
          chart — and it's the exact framing of the viral image itself.
        </p>
        <p className="ds-step-callout">
          Trick: a raw dollar total has no denominator. It doesn't ask
          whether the economy, the population, or prices grew too.
        </p>
      </>
    ),
  },
  {
    metric: "annualized",
    scope: "duel",
    trickLabel: "🔴 Trick #2 — rate, not total",
    headline: "Per year in office, it's not close",
    body: (
      <>
        <p>
          Both terms were four years, so divide by time in office: Biden
          added <strong>$2.13T a year</strong>. Trump added{" "}
          <strong>$1.84T a year</strong> — and that includes 2020, the single
          largest one-year jump in the dataset.
        </p>
        <p className="ds-step-callout">
          Trick: switching to a rate is a legitimate, common adjustment — and
          here it happens to make the raw total look even more one-sided,
          not less.
        </p>
      </>
    ),
  },
  {
    metric: "gdp",
    scope: "duel",
    trickLabel: "🔵 Trick #3 — size vs. the economy",
    headline: "Now measure it against the economy carrying it",
    body: (
      <>
        <p>
          Debt only matters relative to what can service it. By that
          measure, Trump's term saw debt-to-GDP jump{" "}
          <strong>+22 points</strong> (104% → 126%) — almost all of it in
          fiscal year 2020 alone. Biden's term saw the ratio{" "}
          <strong>fall 5 points</strong> (126% → 121%): nominal GDP grew
          faster than the debt did.
        </p>
        <p className="ds-step-callout">
          Trick: swap the denominator from "nothing" to "the size of the
          economy," and the story completely inverts.
        </p>
      </>
    ),
  },
  {
    metric: "gdp",
    scope: "all",
    trickLabel: "🔵 Trick #4 — zoom out",
    headline: "Zoom out and the blame shifts eras entirely",
    body: (
      <>
        <p>
          Widen the same debt-to-GDP lens to every term since 1970. Reagan's
          two terms produced the largest structural jump before the 2008 and
          2020 crises — <strong>+18 points</strong> (32% → 50%), the actual
          start of the modern deficit era everything since has compounded on
          top of. Clinton is the only president whose ratio fell by more than
          Biden's did.
        </p>
        <p className="ds-step-callout">
          Trick: today's fight over one four-year term looks smaller once
          it's one segment of a 50-year, bipartisan trend line.
        </p>
      </>
    ),
  },
  {
    metric: "table",
    scope: "duel",
    headline: "Same two terms, four framings, four different winners",
    body: (
      <>
        <p>
          Every row below is a real, correctly-computed number. Nobody in
          this table is lying. And yet which president "loses" flips
          depending only on which row you read.
        </p>
        <p>
          Two more levers exist that aren't even charted here: whether you
          count gross debt or just debt <em>held by the public</em>{" "}
          (excludes what the government owes itself, e.g. the Social
          Security trust fund), and where exactly you draw the fiscal-year
          boundary between two presidents.
        </p>
      </>
    ),
  },
  {
    metric: "nominal",
    scope: "all",
    headline: "The chart wasn't wrong. It was just never enough",
    body: (
      <>
        <p>
          Nothing you saw above was fabricated — every framing was a real,
          verifiable read of the same Treasury data. The problem isn't that
          one side is lying and the other is honest. It's that a single
          metric plotted between two dots can't answer a question as tangled
          as "whose fault is the debt."
        </p>
        <p>
          Next time a chart like this crosses your feed — from either side —
          the useful question isn't "is this real." It's "what did they have
          to choose not to show me to make it look this clean."
        </p>
      </>
    ),
  },
];

const PARTY_LABEL: Record<"R" | "D", string> = { R: "Republican", D: "Democratic" };

function CompareTable({ terms }: { terms: Term[] }) {
  const trump = terms.find((t) => t.name === "Trump");
  const biden = terms.find((t) => t.name === "Biden");
  if (!trump || !biden) return null;

  const rows: { label: string; trump: string; biden: string; worseFor: "Trump" | "Biden" }[] = [
    {
      label: "Raw dollars added",
      trump: `+$${trump.nominalIncreaseT}T`,
      biden: `+$${biden.nominalIncreaseT}T`,
      worseFor: (biden.nominalIncreaseT ?? 0) > (trump.nominalIncreaseT ?? 0) ? "Biden" : "Trump",
    },
    {
      label: "Per year in office",
      trump: `$${trump.annualizedT}T/yr`,
      biden: `$${biden.annualizedT}T/yr`,
      worseFor: (biden.annualizedT ?? 0) > (trump.annualizedT ?? 0) ? "Biden" : "Trump",
    },
    {
      label: "Change in debt ÷ GDP",
      trump: `${trump.gdpPctDelta! > 0 ? "+" : ""}${trump.gdpPctDelta}pp`,
      biden: `${biden.gdpPctDelta! > 0 ? "+" : ""}${biden.gdpPctDelta}pp`,
      worseFor: (trump.gdpPctDelta ?? 0) > (biden.gdpPctDelta ?? 0) ? "Trump" : "Biden",
    },
    {
      label: "Debt held by the public",
      trump: `+$${trump.publicIncreaseT}T`,
      biden: `+$${biden.publicIncreaseT}T`,
      worseFor: (biden.publicIncreaseT ?? 0) > (trump.publicIncreaseT ?? 0) ? "Biden" : "Trump",
    },
  ];

  return (
    <div className="ds-compare-table-wrap">
      <table className="ds-compare-table">
        <thead>
          <tr>
            <th>Framing</th>
            <th className="ds-th-r">Trump (2017–20)</th>
            <th className="ds-th-d">Biden (2021–24)</th>
            <th>Looks worse for</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="ds-td-r">{r.trump}</td>
              <td className="ds-td-d">{r.biden}</td>
              <td className={r.worseFor === "Trump" ? "ds-td-r" : "ds-td-d"}>{r.worseFor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function App() {
  const { data, error } = useJsonData<DebtSpinData>("/data/debt-spin/data.json");
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (!data) return;
    const handleScroll = () => {
      const steps = document.querySelectorAll<HTMLElement>(".ds-scrolly-step");
      let best = 0;
      let bestRatio = -1;
      steps.forEach((el, i) => {
        const rect = el.getBoundingClientRect();
        const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
        const ratio = visible / rect.height;
        if (ratio > bestRatio) {
          bestRatio = ratio;
          best = i;
        }
      });
      setCurrentStep(best);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, [data]);

  if (error) return <div className="ds-loading">Couldn&apos;t load data: {error.message}</div>;
  if (!data) return <div className="ds-loading">Loading…</div>;

  const step = STORY_STEPS[currentStep] ?? STORY_STEPS[0];

  return (
    <div className="ds-root">
      <header className="ds-story-header">
        <h1 className="ds-title">Same Debt, Two Stories</h1>
        <p className="ds-subtitle">
          One real dataset on U.S. federal debt, spun both directions — a look at how the tricks work, not
          just who's using them.
        </p>
      </header>

      <div className="ds-scrolly-container">
        <div className="ds-scrolly-viz">
          {step.metric === "table" ? (
            <CompareTable terms={data.terms} />
          ) : (
            <DebtChart terms={data.terms} metric={step.metric} scope={step.scope} trickLabel={step.trickLabel} />
          )}
        </div>

        <div className="ds-scrolly-steps">
          {STORY_STEPS.map((s, i) => (
            <div key={i} className="ds-scrolly-step" data-step={i}>
              <div className="ds-step-inner">
                <div className="ds-step-number">
                  {i + 1} / {STORY_STEPS.length}
                </div>
                <h2 className="ds-step-headline">{s.headline}</h2>
                <div className="ds-step-body">{s.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <footer className="ds-sources">
        <p>
          <strong>Sources:</strong> {data.meta.sources.join(" · ")}. Fiscal-year attribution: {data.meta.fyAttributionNote}
          {" "}Latest reading as of {data.meta.latestReadingAsOf} (Trump II's term is still in progress).
        </p>
        <p>
          Party colors above are for identification only — {PARTY_LABEL.R} (red), {PARTY_LABEL.D} (blue) —
          not an editorial judgment about either party.
        </p>
      </footer>
    </div>
  );
}
