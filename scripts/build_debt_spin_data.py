#!/usr/bin/env python3
"""
Build public/data/debt-spin/data.json for the DebtSpin v2 scrollyteller
("the debt chart forks into two, then a specification curve, then the best
available answer").

Raw CSVs live in data/debt_spin/raw/ (gitignored) -- re-fetch any missing
file with https://fred.stlouisfed.org/graph/fredgraph.csv?id=<SERIES>. See
scripts/debt_spin/loaders.py for the series list and FRED-quirk notes.

Everything computed here is independently re-derivable from FRED alone
(gross debt, GDP, interest outlays, revenue/outlays %GDP). Two things are
NOT re-derivable from FRED and are hardcoded below with their source and
vintage instead: the CRFB legislation-scored figures (modeled, not raw
Treasury data) and the Blinder & Watson (2016) growth-by-party finding (an
academic regression result). Both were re-checked against CRFB's live pages
at build time -- see CRFB_* constants below for vintage dates.
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from debt_spin import control, forks, inherited, loaders, taxcuts
from debt_spin.presidents import PRESIDENTS

RAW_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "debt_spin", "raw")
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "data", "debt-spin", "data.json")


# ─── Hardcoded, non-FRED-derivable figures ──────────────────────────────────
# Re-verified live against crfb.org on 2026-08-21 -- both match this session's
# cached figures exactly, nothing to flag as stale.
CRFB = {
    "trump": {
        "netTenYearT": 8.4,
        "exPandemicGrossT": 4.8,
        "exPandemicNetT": 4.8,  # ~no offsetting deficit-reduction laws
        "covidT": 3.6,
        "taxCutT": 2.5,
        "spendingT": 2.3,
        "vintage": "January 10, 2024",
        "source": "https://www.crfb.org/blogs/how-much-did-president-trump-add-debt",
    },
    "biden": {
        "netTenYearT": 4.7,
        "grossIncreasingT": 6.6,
        "grossReducingT": 1.9,
        "exPandemicGrossT": 4.5,
        "exPandemicNetT": 2.6,
        "legislationT": 3.44,
        "executiveActionsT": 1.24,
        "vintage": "April 3, 2025",
        "source": "https://www.crfb.org/blogs/how-much-did-president-biden-add-debt",
        "note": "Use this $4.7T figure, not the stale $4.3T one CRFB published in June 2024 covering only 3yr 5mo of the term.",
    },
    "exPandemicNetRatio": 1.8,  # Trump $4.8T / Biden $2.6T, ex-pandemic, NET basis only
    "houseBudgetCommitteeRebuttal": "https://budget.house.gov/press-release/fact-check-alert-debunking-crfbs-analysis-of-trump-and-biden-impacts-on-the-national-debt",
}

BLINDER_WATSON = {
    "growthUnderD": 4.35,
    "growthUnderR": 2.54,
    "gapPp": 1.80,
    "citation": "Blinder & Watson, “Presidents and the US Economy: An Econometric Exploration,” American Economic Review 2016 (NBER Working Paper 20324)",
    "attributedToPolicy": False,
    "note": "The gap is large and statistically significant but the authors attribute it mainly to luck -- benign oil shocks, superior productivity growth, a more favorable international environment, and more optimistic consumer expectations under Democratic presidents -- not fiscal or monetary policy choices.",
}


def build():
    gross = loaders.load_gross_debt_fyend(os.path.join(RAW_DIR, "gfdebtn.csv"))
    public_debt = loaders.load_annual_fyend(os.path.join(RAW_DIR, "fygfdpub.csv"))
    gdp = loaders.load_gdp_annual(os.path.join(RAW_DIR, "gdpa.csv"))
    latest_date, latest_gross = loaders.latest_reading(os.path.join(RAW_DIR, "gfdebtn.csv"))
    interest = loaders.load_annual_fyend(os.path.join(RAW_DIR, "fyoint.csv"))
    revenue_pct = loaders.load_annual_fyend(os.path.join(RAW_DIR, "revenue_gdp.csv"))
    outlays_pct = loaders.load_annual_fyend(os.path.join(RAW_DIR, "outlays_gdp.csv"))

    # gdpdef.csv is quarterly like gfdebtn.csv -- same FY-end (July-01 row) convention
    deflator = {}
    with open(os.path.join(RAW_DIR, "gdpdef.csv")) as f:
        import csv
        r = csv.reader(f)
        next(r)
        for date, val in r:
            if val in (".", ""):
                continue
            y, m, _d = date.split("-")
            if m == "07":
                deflator[int(y)] = float(val)

    series = forks.build_series(gross, gdp)

    # ─── Act 1 : absolute debt level, uncut, 1970-latest ────────────────
    debt_level = [
        {"fy": fy, "value": round(gross[fy] / 1000, 3)}
        for fy in sorted(gross.keys()) if fy >= 1970
    ]
    if latest_gross is not None and (not debt_level or debt_level[-1]["fy"] < 2026):
        debt_level.append({"fy": 2026, "value": round(latest_gross / 1000, 3), "partial": True, "asOf": latest_date})

    # ─── terms[] : per-president base data + Act-1 line-chart paths ────────
    terms = []
    for name, party, fy_start, fy_end in PRESIDENTS:
        baseline_fy = fy_start - 1
        g0 = gross.get(baseline_fy)
        ongoing = fy_end is None
        g_end = latest_gross if ongoing else gross.get(fy_end)
        p0 = public_debt.get(baseline_fy)
        p_end = None if ongoing else public_debt.get(fy_end)
        gdp0 = gdp.get(baseline_fy)
        gdp_end = gdp.get(fy_end) if not ongoing else gdp.get(max(y for y in gdp if y <= 2026))

        nominal_path = [{"fy": baseline_fy, "value": 0.0}]
        for fy in range(fy_start, (fy_end if not ongoing else 2026) + 1):
            if fy in gross and g0 is not None:
                nominal_path.append({"fy": fy, "value": round(gross[fy] - g0, 1)})
        if ongoing and nominal_path[-1]["fy"] < 2026 and g0 is not None and latest_gross is not None:
            nominal_path.append({"fy": 2026, "value": round(latest_gross - g0, 1), "partial": True, "asOf": latest_date})

        years_in_office = (fy_end if fy_end else 2028) - fy_start + 1
        nominal_incr = (g_end - g0) if (g_end is not None and g0 is not None) else None
        annualized = (nominal_incr / years_in_office) if nominal_incr is not None else None
        gdp_pct_start = (g0 / gdp0 * 100) if (g0 and gdp0) else None
        gdp_pct_end = (g_end / gdp_end * 100) if (g_end and gdp_end) else None
        gdp_delta = (gdp_pct_end - gdp_pct_start) if (gdp_pct_start is not None and gdp_pct_end is not None) else None
        public_incr = (p_end - p0) if (p0 is not None and p_end is not None) else None

        terms.append({
            "name": name,
            "party": party,
            "fyStart": fy_start,
            "fyEnd": fy_end,
            "ongoing": ongoing,
            "asOfDate": latest_date if ongoing else None,
            "nominalIncreaseT": round(nominal_incr / 1000, 2) if nominal_incr is not None else None,
            "annualizedT": round(annualized / 1000, 2) if annualized is not None else None,
            "gdpPctStart": round(gdp_pct_start, 1) if gdp_pct_start is not None else None,
            "gdpPctEnd": round(gdp_pct_end, 1) if gdp_pct_end is not None else None,
            "gdpPctDelta": round(gdp_delta, 1) if gdp_delta is not None else None,
            "publicIncreaseT": round(public_incr / 1000, 2) if public_incr is not None else None,
            "nominalPath": nominal_path,
        })

    # ─── Act 2 panels ────────────────────────────────────────────────────
    # RED never changes across beats 2-6 -- it's the original viral chart
    # (whole presidency, standard FY, nominal $) throughout. BLUE picks the
    # opposite option at each fork, one at a time, in escalating-effect-size
    # order, arriving at (per year, shifted FY, % of GDP) by beat 4.
    red_panel = [
        {"name": n, "party": p, "value": round(v / 1000, 2)}
        for n, p, v in [(r["name"], r["party"], r["value"]) for r in forks.ranked(series, "whole", "standard", "nominal", "include")]
    ]
    blue_after_fork1 = forks.ranked(series, "perYear", "standard", "nominal", "include")
    blue_after_fork2 = forks.ranked(series, "perYear", "shifted", "nominal", "include")
    blue_after_fork3 = forks.ranked(series, "perYear", "shifted", "pctGdp", "include")

    def fmt_panel(rows, unit):
        out = []
        for r in rows:
            v = r["value"] / 1000 if unit == "T" else r["value"]
            out.append({"name": r["name"], "party": r["party"], "value": round(v, 2)})
        return out

    panels = {
        "red": red_panel,  # unit: $T, unchanging
        "blueFork1": fmt_panel(blue_after_fork1, "T"),   # $T/yr
        "blueFork2": fmt_panel(blue_after_fork2, "T"),   # $T/yr, shifted FY
        "blueFork3": fmt_panel(blue_after_fork3, "pp"),  # pp GDP/yr, shifted FY -- final BLUE
    }

    crisis_duel = forks.crisis_duel(series)
    real_dollars = forks.real_dollars_footnote(gross, deflator, base_year=2024)

    spec_curve = forks.specification_curve(series)
    villains = forks.villain_counts(spec_curve)

    trifecta = control.trifecta_summary(gross, series)
    config = control.config_breakdown(gross, series)

    interest_share = inherited.interest_share(gross, interest)
    crisis_concentration = inherited.crisis_concentration(gross, series["nominal"])

    tax_persistence = taxcuts.tax_cut_persistence(revenue_pct)
    era_gaps = taxcuts.era_gaps(outlays_pct, revenue_pct)

    payload = {
        "meta": {
            "sources": [
                "U.S. Treasury / FRED series GFDEBTN (Federal Debt: Total Public Debt)",
                "FRED series FYGFDPUB (Debt Held by the Public)",
                "FRED series GDPA (Nominal GDP, annual) and NGDPPOT (potential GDP)",
                "FRED series GDPDEF (GDP price deflator)",
                "FRED series FYOINT (federal interest outlays)",
                "FRED series FYFRGDA188S / FYONGDA188S (federal receipts / outlays, % of GDP)",
                "Committee for a Responsible Federal Budget, legislation-scored debt attribution (see crfb vintages below)",
                "Blinder & Watson (2016), American Economic Review / NBER w20324",
            ],
            "latestReadingAsOf": latest_date,
            "fyAttributionNote": "Standard convention: a president is attributed every FY starting with the one ending in their inauguration year. Fork 2 (beat 3) shows what changes if that boundary shifts by one year.",
            "controlTableNote": "House/Senate control approximated by the Congress seated as of January of each fiscal year (covers 9 of the FY's 12 months); see scripts/debt_spin/presidents.py for the full derivation and the June 2001 Jeffords-switch handling.",
        },
        "terms": terms,
        "debtLevel": debt_level,
        "panels": panels,
        "crisisDuel": crisis_duel,
        "realDollarsFootnote": real_dollars,
        "specCurve": {"specs": spec_curve, "villainCounts": villains},
        "trifecta": {**trifecta, "configBreakdown": config},
        "crfb": CRFB,
        "interestInherited": interest_share,
        "crisisConcentration": crisis_concentration,
        "taxCutPersistence": tax_persistence,
        "eraGaps": era_gaps,
        "blinderWatson": BLINDER_WATSON,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w") as f:
        json.dump(payload, f, indent=2)
    print(f"Wrote {OUT_PATH}")
    print(f"  {len(terms)} terms, {len(spec_curve)} specs, villains: {villains}")
    print(f"  D trifecta {trifecta['d']['totalT']}T/{trifecta['d']['n']}yr  R trifecta {trifecta['r']['totalT']}T/{trifecta['r']['n']}yr")


if __name__ == "__main__":
    build()
