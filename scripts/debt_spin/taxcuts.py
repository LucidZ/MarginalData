"""Tax-cut persistence (revenue as % of GDP, before vs after) and the
"revenue problem or spending problem" baseline-fork illustration.

These support the §5 MUST-state finding that Reagan's and TCJA's cuts show
no persistent aggregate revenue drop -- only the Bush 2001-03 cuts do --
which is a more honest answer than either party's talking point.
"""


def _avg(series, y0, y1):
    vals = [series[y] for y in range(y0, y1 + 1) if y in series]
    return sum(vals) / len(vals) if vals else None


TAX_ACTS = [
    {"name": "Reagan ERTA (1981)", "before": (1976, 1980), "after": (1982, 2001)},
    {"name": "Bush EGTRRA/JGTRRA (2001-03)", "before": (1996, 2000), "after": (2004, 2023)},
    {"name": "Trump TCJA (2017)", "before": (2012, 2016), "after": (2018, 2025)},
]

ERA_GAPS = [
    {"label": "1970-80", "range": (1970, 1980)},
    {"label": "1982-2000", "range": (1982, 2000)},
    {"label": "2002-16", "range": (2002, 2016)},
    {"label": "2018-25", "range": (2018, 2025)},
]


def tax_cut_persistence(revenue_pct_gdp):
    out = []
    for act in TAX_ACTS:
        before = _avg(revenue_pct_gdp, *act["before"])
        after = _avg(revenue_pct_gdp, *act["after"])
        persists = None
        if before is not None and after is not None:
            persists = after < before - 0.3  # meaningful, not noise-level, drop
        out.append({
            "name": act["name"],
            "beforePct": round(before, 2) if before is not None else None,
            "afterPct": round(after, 2) if after is not None else None,
            "persists": persists,
        })
    return out


def era_gaps(outlays_pct_gdp, revenue_pct_gdp):
    out = []
    for era in ERA_GAPS:
        o = _avg(outlays_pct_gdp, *era["range"])
        r = _avg(revenue_pct_gdp, *era["range"])
        out.append({
            "label": era["label"],
            "gapPp": round(o - r, 2) if (o is not None and r is not None) else None,
        })
    return out


def revenue_or_spending_baseline(outlays_pct_gdp, revenue_pct_gdp, today_year):
    """Same today's deficit (outlays - revenue), decomposed against three
    different historical baselines -- "is it a revenue problem or a spending
    problem" is itself a baseline choice, not a fact."""
    today_out = outlays_pct_gdp[today_year]
    today_rev = revenue_pct_gdp[today_year]
    today_deficit = today_out - today_rev

    baselines = {
        "1970s avg": (1970, 1979),
        "1990s avg": (1990, 1999),
        "year-2000 peak": (2000, 2000),
    }
    out = []
    for label, (y0, y1) in baselines.items():
        base_out = _avg(outlays_pct_gdp, y0, y1)
        base_rev = _avg(revenue_pct_gdp, y0, y1)
        spending_gap = today_out - base_out
        revenue_gap = base_rev - today_rev
        total_gap = spending_gap + revenue_gap
        out.append({
            "baseline": label,
            "revenuePct": round(revenue_gap / total_gap * 100, 0) if total_gap else None,
            "spendingPct": round(spending_gap / total_gap * 100, 0) if total_gap else None,
        })
    return {"todayYear": today_year, "todayDeficitPp": round(today_deficit, 2), "baselines": out}
