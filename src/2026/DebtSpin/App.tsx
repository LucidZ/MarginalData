import { useEffect, useState } from "react";
import DebtChart, { type PanelSpec } from "./DebtChart";
import { useJsonData } from "../../hooks/useJsonData";
import type { DebtSpinData, ChartMode } from "./types";
import "./App.css";

interface StepConfig {
  mode: ChartMode;
  trickLabel?: string;
  panels?: { left: PanelSpec; right: PanelSpec };
  showReceipts?: boolean;
  headline: string;
  body: React.ReactNode;
}

function buildSteps(data: DebtSpinData): StepConfig[] {
  const ORIGINAL: PanelSpec = {
    title: "Original chart",
    rows: data.panels.red,
    unit: "T",
    badges: [],
  };

  return [
    {
      mode: "singleLine",
      trickLabel: "Total federal debt, FY1970–2026",
      headline: "The one chart everyone agrees on",
      body: (
        <>
          <p>
            This is the total federal debt, no party colors, fiscal year 1970 through today:{" "}
            <strong>$379 billion → $39.1 trillion</strong>. Every single year it climbs. Nobody
            disputes this line — it's just Treasury data.
          </p>
          <p>
            But nobody can blame a president for a line. Turning it into an argument about who's at
            fault means cutting it into pieces — and the very first cut is already a choice. Watch what
            happens next.
          </p>
        </>
      ),
    },
    {
      mode: "twinPanels",
      panels: {
        left: ORIGINAL,
        right: {
          title: "Fork 1: per year",
          rows: data.panels.blueFork1,
          unit: "Tyr",
          badges: ["Per year, not whole term"],
        },
      },
      headline: "Cut it by president, and you've already made a choice",
      body: (
        <>
          <p>
            Left: total debt added during each full presidency, raw dollars. This is the viral chart —
            Obama and Biden top it, both Democrats, Trump's first term close behind.
          </p>
          <p>
            Right: identical rule for which fiscal years belong to which president, identical real
            numbers — just divided by years in office. It's a completely ordinary, defensible
            adjustment. Biden's still worst, now by rate ($2.13T/yr). But Obama drops from the single
            worst offender all the way to 3rd place.
          </p>
          <p className="ds-step-callout">
            One honest tweak already reordered the list — with no number changed, only rearranged.
          </p>
        </>
      ),
    },
    {
      mode: "twinPanels",
      panels: {
        left: ORIGINAL,
        right: {
          title: "Fork 1+2: shifted FY",
          rows: data.panels.blueFork2,
          unit: "Tyr",
          badges: ["+ FY boundary shifted later"],
        },
      },
      headline: "Who owns the year a president hands off?",
      body: (
        <>
          <p>
            Every "president's first year" chart assumes a clean handoff on inauguration day. The
            federal fiscal year doesn't reset then — a new president's first attributed budget year is
            usually one their predecessor actually wrote and signed into law.
          </p>
          <p>
            Shift every term's boundary one fiscal year later — crediting each president with the
            budget they actually controlled, not the one they inherited — and Bush 43's rate jumps
            from $0.54T/yr to $0.76T/yr, a 40% swing from redrawing one line on a calendar. (On a
            whole-term basis the same shift moves Bush 43 from $4.35T to $6.10T — the boundary, not
            the per-year math, is doing the work.)
          </p>
        </>
      ),
    },
    {
      mode: "twinPanels",
      panels: {
        left: ORIGINAL,
        right: {
          title: "Fork 1+2+3: % of GDP",
          rows: data.panels.blueFork3,
          unit: "ppyr",
          badges: ["+ % of GDP, not $"],
        },
      },
      headline: "The biggest lever isn't time. It's the denominator.",
      body: (
        <>
          <p>
            Debt only means something relative to the economy that has to service it. Swap raw dollars
            for the change in debt as a share of GDP, per year — and the right-hand chart stops being a
            version of the left one. Different axis, different units, different winner entirely.
          </p>
          <p>
            Trump's first term now leads, at <strong>+4.15 points of GDP a year</strong>. The next two
            spots — Bush 43 and Bush 41 — are Republicans too. Zero Democrats in the new top three.
          </p>
        </>
      ),
    },
    {
      mode: "crisisDuel",
      trickLabel: "Fork 4 — do crisis years count?",
      headline: "One more lever: do crises count?",
      body: (
        <>
          <p>
            FY2009, FY2020, and FY2021 each contain a once-a-generation shock — the financial crisis,
            then COVID. Drop just those three fiscal years from a calendar-time comparison, and Trump's
            whole-term total collapses 57%: $7.37T down to $3.15T.
          </p>
          <p className="ds-step-callout">
            The paradox: pull the crisis year out of Biden's term instead, and his per-year rate rises,
            from $2.13T to $2.35T — the crisis year he inherited (FY2021) was actually below his
            non-crisis average. "Removing the outlier" doesn't always help the case it was removed for.
          </p>
        </>
      ),
    },
    {
      mode: "twinPanels",
      showReceipts: true,
      panels: {
        left: {
          title: "Case vs. Democrats",
          rows: data.panels.red,
          unit: "T",
          badges: [
            "Whole presidency, not per year",
            "Standard FY, not shifted",
            "Nominal $, not % of GDP",
            "Crisis years included (both sides)",
          ],
        },
        right: {
          title: "Case vs. Republicans",
          rows: data.panels.blueFork3,
          unit: "ppyr",
          badges: [
            "Per year, not whole presidency",
            "Shifted FY, not standard",
            "% of GDP, not nominal $",
            "Crisis years included (both sides)",
          ],
        },
      },
      headline: "Two finished charts. Zero fabricated numbers. Opposite villains.",
      body: (
        <>
          <p>
            Every number in both panels is real and independently checkable against the U.S. Treasury.
            Neither side invented anything — they each made three defensible choices, consistently, in
            whichever direction flattered a conclusion they'd already reached.
          </p>
          <p>
            Two more levers exist that aren't pictured here, and both roughly wash out: gross debt vs.
            debt held by the public barely reorders anyone, and adjusting for inflation doesn't rescue
            either party's villain — in constant FY2024 dollars, Biden's real total ($8.91T) and Trump's
            ($8.88T) are close enough to call a tie.
          </p>
        </>
      ),
    },
    {
      mode: "specCurve",
      headline: "Run every combination, and 5 different people are “the worst”",
      body: (
        <>
          <p>
            Four binary forks — whole vs. per-year, standard vs. shifted fiscal year, nominal vs. % of
            GDP, crisis years in or out — make 16 total specifications. Run all 16, and the "worst
            president" title lands on Biden in 6, Obama in 5, Trump in 2, Bush 41 in 2, Bush 43 in 1.
          </p>
          <p className="ds-step-callout">
            This chart doesn't make any single finding more true. Running every specification measures
            how <em>fragile</em> a conclusion is, not how correct it is — a finding that survives all 16
            specs deserves more trust than one that only survives one.
          </p>
          <p>
            Worth being honest about the pattern too: 11 of the 16 specs land on a Democrat. Not because
            Democrats spend more — the numbers in a moment say they don't. It's that debt compounds on
            top of whatever came before, Democrats have simply held the presidency more recently in this
            56-year window, and two of the largest single-year shocks (2009, 2020–21) landed on their
            watch.
          </p>
        </>
      ),
    },
    {
      mode: "trifecta",
      headline: "Escape attempt: forget presidents, blame whichever party ran everything",
      body: (
        <>
          <p>
            Maybe the president is the wrong unit — maybe it's whoever controlled the White House,
            House, and Senate together. Do that, and it's close to a dead heat: Democratic trifectas
            added $0.84T/year on average across 10 years; Republican trifectas, $0.82T/year across 8.
          </p>
          <p>
            Pick a different lens on those same trifecta years and the tie breaks differently every
            time: drop the crisis years and Republicans look worse ($0.82T/yr vs. $0.63T/yr).
            Switch to % of GDP and Democrats look roughly twice as bad. The trap doesn't have a floor —
            reframing the unit of blame just opens a new fork.
          </p>
          <p className="ds-step-callout">
            One real finding survives here: across 56 years, the only government configuration that
            ever reduced debt as a share of GDP, on average, was a Democratic president with a
            Republican Congress (−0.77pp/yr — the Clinton/Gingrich years). Both parties claim credit
            for it.
          </p>
        </>
      ),
    },
    {
      mode: "crfb",
      headline: "The more defensible answer: score the laws, not the calendar",
      body: (
        <>
          <p>
            The Committee for a Responsible Federal Budget doesn't ask whose fiscal years these were —
            it reads every bill and executive action a president actually signed and totals its own
            ten-year borrowing cost. By that method, Trump's first term signed <strong>$8.4T</strong> of
            new ten-year debt; Biden's term signed <strong>$4.7T</strong> — the opposite ranking from
            every calendar-time chart above.
          </p>
          <p className="ds-step-callout">
            Even this method forks. Strip out pandemic-era laws and compare the remaining bills{" "}
            <em>gross</em> — before crediting either side's offsetting savings — and they're close to
            tied: $4.8T vs. $4.5T. Only on a <em>net</em> basis, after crediting Biden's savings laws
            like the Fiscal Responsibility Act, does Trump pull ahead, at roughly 1.8×. Which number is
            "the" answer depends on whether a law that raises spending in one place and cuts it in
            another should net out.
          </p>
          <p>
            This method is scored, not choice-free — the House Budget Committee has publicly disputed
            CRFB's methodology. But scoring signed legislation is a meaningfully different exercise from
            picking a favorable fiscal-year boundary: it measures what a president chose to do, not
            which slice of the calendar their name happened to be attached to. (For what it's worth:
            neither Reagan's 1981 cuts nor 2017's TCJA produced a lasting drop in revenue as a share of
            GDP — only the 2001-03 Bush cuts did, and even that partly reflects the dot-com bubble
            unwinding, since the pre-cut baseline was inflated by 2000's capital-gains spike. Not the
            story either party tells about tax cuts.)
          </p>
        </>
      ),
    },
    {
      mode: "interestBars",
      headline: "Presidents inherit more than they choose",
      body: (
        <>
          <p>
            A meaningful share of "their" debt growth is just interest on debt they didn't borrow.
            Clinton paid more in interest than his own term's entire debt increase (112.6%). Obama and
            Trump's first term sit lowest, under 20% — both governed through the eras with the lowest
            interest rates in decades, largely a matter of timing, not choices.
          </p>
          <p>
            And $8.61T of the $37.28T added since 1970 — 23% of it all — came from just 4 crisis fiscal
            years (2008, 2009, 2020, 2021), split almost evenly by party ($5.24T under Republican
            presidents, $3.37T under Democratic ones).
          </p>
          <p>
            Economists Blinder and Watson found GDP growth really has run faster under Democratic
            presidents since 1949 — 4.35% vs. 2.54%, a real, statistically significant gap. Their own
            conclusion: it isn't fiscal or monetary policy. Mostly luck — oil shocks, productivity
            swings, and consumer confidence that happened to land where they landed.
          </p>
          <p>
            The chart genre asks "who." The data can mostly only answer "what." And the best available
            "who" answer — score the actions, not the calendar — agrees with neither team's favorite
            chart.
          </p>
        </>
      ),
    },
  ];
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

  const steps = buildSteps(data);
  const step = steps[currentStep] ?? steps[0];

  return (
    <div className="ds-root">
      <header className="ds-story-header">
        <h1 className="ds-title">One Debt Chart, Forked Both Ways</h1>
        <p className="ds-subtitle">
          The same real Treasury data, split into the two opposite charts both parties already believe
          — then a specification curve, then the best answer available.
        </p>
      </header>

      <div className="ds-scrolly-container">
        <div className="ds-scrolly-viz">
          <DebtChart data={data} mode={step.mode} trickLabel={step.trickLabel} panels={step.panels} showReceipts={step.showReceipts} />
        </div>

        <div className="ds-scrolly-steps">
          {steps.map((s, i) => (
            <div key={i} className="ds-scrolly-step" data-step={i}>
              <div className="ds-step-inner">
                <div className="ds-step-number">
                  {i + 1} / {steps.length}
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
          <strong>Sources:</strong> {data.meta.sources.slice(0, 6).join(" · ")}. CRFB Trump figures
          vintage {data.crfb.trump.vintage}; CRFB Biden figures vintage {data.crfb.biden.vintage}{" "}
          (re-checked against crfb.org at build time). {data.meta.controlTableNote}
        </p>
        <p>
          {data.meta.fyAttributionNote} Latest reading as of {data.meta.latestReadingAsOf} (Trump II's
          term is still in progress and excluded from every ranking above).
        </p>
        <p>
          Party colors above are for identification only — Republican (red), Democratic (blue) — not an
          editorial judgment about either party.
        </p>
      </footer>
    </div>
  );
}
