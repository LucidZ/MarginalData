"""The 4-fork specification engine.

Every "spin" in the story is a combination of four independent binary
choices about how to attribute and measure debt growth by president:

  turn     "whole"    total added across the full term
           "perYear"  total / years actually counted (see crisis note below)
  fy       "standard" president attributed FY(inaug)..FY(next inaug - 1)
           "shifted"  president attributed FY(inaug+1)..FY(next inaug)
                      (their first full FY where they wrote the budget)
  metric   "nominal"  raw dollar change in gross federal debt
           "pctGdp"   change in (gross debt / nominal GDP), percentage points
  crisis   "include"  every attributed FY counts
           "exclude"  FY2009, FY2020, FY2021 dropped from both the numerator
                      and (for "perYear") the divisor

2^4 = 16 combinations = the specification curve. All values are derived
purely from FRED GFDEBTN (gross debt) and GDPA (nominal GDP); no modeled
counterfactuals.
"""

from .presidents import PRESIDENTS, PARTY_OF

CRISIS_FYS = {2009, 2020, 2021}


def build_series(gross, gdp):
    """Per-fiscal-year marginal deltas, keyed by FY, for both metrics.

    Both telescope exactly (sum of deltas across a range == endpoint
    difference) regardless of the FY-boundary convention used to pick the
    range, so the same two series drive every fork combination.
    """
    years = sorted(gross.keys())
    nominal_delta = {y: gross[y] - gross[y - 1] for y in years if (y - 1) in gross}
    pct_by_fy = {y: gross[y] / gdp[y] * 100 for y in years if y in gdp}
    pctgdp_delta = {y: pct_by_fy[y] - pct_by_fy[y - 1] for y in pct_by_fy if (y - 1) in pct_by_fy}
    return {"nominal": nominal_delta, "pctGdp": pctgdp_delta}


def _included_fys(fy_start, fy_end, fyb):
    if fyb == "standard":
        baseline, end = fy_start - 1, fy_end
    else:
        baseline, end = fy_start, fy_end + 1
    return list(range(baseline + 1, end + 1))


def spec_value(series, fy_start, fy_end, turn, fyb, metric, crisis):
    """A single (president, spec) outcome value, or None if data is missing."""
    delta = series[metric]
    included = _included_fys(fy_start, fy_end, fyb)
    if any(y not in delta for y in included):
        return None
    excluded = [y for y in included if crisis == "exclude" and y in CRISIS_FYS]
    total = sum(delta[y] for y in included) - sum(delta[y] for y in excluded)
    n = len(included) - len(excluded)
    if n <= 0:
        return None
    return total / n if turn == "perYear" else total


def completed_presidents():
    """Presidents with a finished term -- the pool used for rankings and the
    specification curve. Trump II is excluded (ongoing, not comparable)."""
    return [(name, party, fs, fe) for name, party, fs, fe in PRESIDENTS if fe is not None]


def ranked(series, turn, fyb, metric, crisis):
    """All completed presidents' values for one spec, sorted worst-first."""
    out = []
    for name, party, fs, fe in completed_presidents():
        v = spec_value(series, fs, fe, turn, fyb, metric, crisis)
        if v is not None:
            out.append({"name": name, "party": party, "value": v})
    out.sort(key=lambda r: r["value"], reverse=True)
    return out


def specification_curve(series):
    """All 16 specs. Each spec's plotted outcome is the z-score of its worst
    (highest-value) president within that spec's own cross-sectional
    distribution -- a dimensionless "how much of an outlier is the villain"
    measure, since raw units differ across specs ($T, $T/yr, pp, pp/yr) and
    aren't otherwise comparable on one axis. Sorted ascending by z-score,
    the standard specification-curve layout."""
    import statistics

    specs = []
    for turn in ("whole", "perYear"):
        for fyb in ("standard", "shifted"):
            for metric in ("nominal", "pctGdp"):
                for crisis in ("include", "exclude"):
                    r = ranked(series, turn, fyb, metric, crisis)
                    if not r:
                        continue
                    values = [row["value"] for row in r]
                    mean = statistics.mean(values)
                    stdev = statistics.pstdev(values) or 1.0
                    worst = r[0]
                    z = (worst["value"] - mean) / stdev
                    specs.append({
                        "turn": turn,
                        "fy": fyb,
                        "metric": metric,
                        "crisis": crisis,
                        "worst": worst["name"],
                        "worstParty": worst["party"],
                        "value": round(worst["value"], 3),
                        "z": round(z, 3),
                    })
    specs.sort(key=lambda s: s["z"])
    return specs


def villain_counts(specs):
    counts = {}
    for s in specs:
        counts[s["worst"]] = counts.get(s["worst"], 0) + 1
    return counts


def crisis_duel(series, name_a="Trump", name_b="Biden"):
    """Standard-FY, whole-vs-per-year, crisis in/out for the two most-argued
    terms -- the illustrative "does a crisis count" comparison (beat 5)."""
    by_name = {name: (fs, fe) for name, _p, fs, fe in PRESIDENTS if name in (name_a, name_b)}
    out = {}
    for name, (fs, fe) in by_name.items():
        whole_incl = spec_value(series, fs, fe, "whole", "standard", "nominal", "include")
        whole_excl = spec_value(series, fs, fe, "whole", "standard", "nominal", "exclude")
        peryr_incl = spec_value(series, fs, fe, "perYear", "standard", "nominal", "include")
        peryr_excl = spec_value(series, fs, fe, "perYear", "standard", "nominal", "exclude")
        pct_change = None
        if whole_incl:
            pct_change = (whole_excl - whole_incl) / whole_incl * 100
        out[name] = {
            "party": PARTY_OF[name],
            "wholeIncludeT": round(whole_incl / 1000, 2) if whole_incl is not None else None,
            "wholeExcludeT": round(whole_excl / 1000, 2) if whole_excl is not None else None,
            "wholePctChange": round(pct_change, 1) if pct_change is not None else None,
            "perYearIncludeT": round(peryr_incl / 1000, 2) if peryr_incl is not None else None,
            "perYearExcludeT": round(peryr_excl / 1000, 2) if peryr_excl is not None else None,
        }
    return out


def real_dollars_footnote(gross, defl, base_year=2024):
    """Flow-deflate each FY's incremental nominal debt at that FY's own GDP
    deflator, expressed in constant base_year dollars, then sum across each
    term. (Deflating the two endpoint STOCKS instead of the flow gives a
    different -- and misleading -- answer, since it nets out decades of
    pre-existing debt against the price level; this deflates only the
    increment actually borrowed during the term.)"""
    deltas = {y: gross[y] - gross[y - 1] for y in gross if (y - 1) in gross}
    base_defl = defl[base_year]

    def flow_real(fy_start, fy_end):
        total = 0.0
        for y in range(fy_start, fy_end + 1):
            if y in deltas and y in defl:
                total += deltas[y] * base_defl / defl[y]
        return total / 1000

    trump = flow_real(2017, 2020)
    biden = flow_real(2021, 2024)
    return {
        "baseYear": base_year,
        "trumpRealT": round(trump, 2),
        "bidenRealT": round(biden, 2),
    }
