#!/usr/bin/env python3
"""
Build public/data/debt-spin/data.json for the "Same Debt, Two Stories" scrollyteller.

Sources (raw CSVs in data/debt_spin/raw/, all pulled fresh from FRED, gitignored —
re-fetch with the curl commands below if missing):

  gfdebtn.csv  <- https://fred.stlouisfed.org/graph/fredgraph.csv?id=GFDEBTN
                  Federal Debt: Total Public Debt (gross), quarterly, $ millions.
                  NOTE: FRED labels each quarterly row by the *start* of the
                  quarter, but the value is the stock as of that quarter's
                  *last* day. So the row dated "YYYY-07-01" (Q3: Jul-Sep) is
                  the fiscal-year-end (Sept 30, YYYY) reading. Verified against
                  known published figures (e.g. 2000-07-01 -> $5,674,179M,
                  matches the widely-cited $5.674T end-of-FY2000 figure).

  fygfdpub.csv <- https://fred.stlouisfed.org/graph/fredgraph.csv?id=FYGFDPUB
                  Debt Held by the Public, annual, dated YYYY-09-30 directly
                  (already fiscal-year-end, no offset needed), $ billions.

  gdpa.csv     <- https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDPA
                  Nominal GDP, annual (calendar year), $ billions. Used as an
                  approximation for the %-of-GDP framing (fiscal year ends
                  Sept 30, so we pair it with the calendar year GDP reading
                  nearest that date) -- fine for an illustrative comparison,
                  not intended as a precise fiscal-year GDP series.

Fiscal-year attribution convention (matches the viral "debt by president"
chart's own stated footnote): a president is attributed every fiscal year
starting with the FY that *ends* in their inauguration/swearing-in year,
through the FY ending in their successor's inauguration year minus one. This
is a real, disputed editorial choice (the first attributed FY's budget was
usually written by the outgoing administration) -- exposing exactly that
choice is one of the story's own steps, not an oversight here.
"""

import csv
import json
import os

RAW_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "debt_spin", "raw")
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "data", "debt-spin", "data.json")


def load_gross_debt_fyend(path):
    """gfdebtn.csv quarterly -> {fiscal_year: $billions at FY-end}."""
    out = {}
    with open(path) as f:
        r = csv.reader(f)
        next(r)
        for date, val in r:
            if val in (".", ""):
                continue
            y, m, _d = date.split("-")
            if m == "07":  # Q3 label -> value as of Sept 30 (FY-end)
                out[int(y)] = float(val) / 1000.0  # $millions -> $billions
    return out


def load_public_debt_fyend(path):
    """fygfdpub.csv annual, already dated YYYY-09-30 -> {fiscal_year: $billions}."""
    out = {}
    with open(path) as f:
        r = csv.reader(f)
        next(r)
        for date, val in r:
            if val in (".", ""):
                continue
            y, _m, _d = date.split("-")
            out[int(y)] = float(val)
    return out


def load_gdp_annual(path):
    """gdpa.csv annual (calendar year) -> {year: $billions}."""
    out = {}
    with open(path) as f:
        r = csv.reader(f)
        next(r)
        for date, val in r:
            if val in (".", ""):
                continue
            out[int(date.split("-")[0])] = float(val)
    return out


def latest_reading(path):
    """Most recent available quarterly gross-debt reading, whatever its actual as-of date."""
    latest_date, latest_val = None, None
    with open(path) as f:
        r = csv.reader(f)
        next(r)
        for date, val in r:
            if val in (".", ""):
                continue
            latest_date, latest_val = date, float(val) / 1000.0
    return latest_date, latest_val


PRESIDENTS = [
    # name,      party, first attributed FY, last attributed FY (None = still ongoing)
    ("Nixon",    "R", 1969, 1973),
    ("Ford",     "R", 1974, 1976),
    ("Carter",   "D", 1977, 1980),
    ("Reagan",   "R", 1981, 1988),
    ("Bush 41",  "R", 1989, 1992),
    ("Clinton",  "D", 1993, 2000),
    ("Bush 43",  "R", 2001, 2008),
    ("Obama",    "D", 2009, 2016),
    ("Trump",    "R", 2017, 2020),
    ("Biden",    "D", 2021, 2024),
    ("Trump II", "R", 2025, None),
]


def build():
    gross = load_gross_debt_fyend(os.path.join(RAW_DIR, "gfdebtn.csv"))
    public = load_public_debt_fyend(os.path.join(RAW_DIR, "fygfdpub.csv"))
    gdp = load_gdp_annual(os.path.join(RAW_DIR, "gdpa.csv"))
    latest_date, latest_gross = latest_reading(os.path.join(RAW_DIR, "gfdebtn.csv"))

    terms = []
    for name, party, fy_start, fy_end in PRESIDENTS:
        baseline_fy = fy_start - 1
        g0 = gross.get(baseline_fy)
        ongoing = fy_end is None
        g_end = latest_gross if ongoing else gross.get(fy_end)
        p0 = public.get(baseline_fy)
        p_end = None if ongoing else public.get(fy_end)  # public series has no partial-year reading
        gdp0 = gdp.get(baseline_fy)
        gdp_end = gdp.get(fy_end) if not ongoing else gdp.get(max(y for y in gdp if y <= 2026))

        # Year-by-year path within the term, both metrics, for the line-chart trajectory.
        # x = fiscal year, y = cumulative change since the term's baseline (reset to 0 at term start).
        nominal_path = [{"fy": baseline_fy, "value": 0.0}]
        gdp_path = [{"fy": baseline_fy, "value": 0.0}]
        last_fy_with_data = baseline_fy
        for fy in range(fy_start, (fy_end if not ongoing else 2026) + 1):
            if fy in gross and g0 is not None:
                nominal_path.append({"fy": fy, "value": round(gross[fy] - g0, 1)})
                last_fy_with_data = fy
            if fy in gdp and gdp0 is not None and g0 is not None and fy in gross:
                pct_now = gross[fy] / gdp[fy] * 100
                pct_base = g0 / gdp0 * 100
                gdp_path.append({"fy": fy, "value": round(pct_now - pct_base, 1)})
        if ongoing and (not nominal_path or nominal_path[-1]["fy"] < 2026):
            # append the latest partial-year reading so the in-progress term shows current data
            if g0 is not None and latest_gross is not None:
                nominal_path.append({"fy": 2026, "value": round(latest_gross - g0, 1), "partial": True, "asOf": latest_date})

        years_in_office = (fy_end if fy_end else 2028) - fy_start + 1  # Trump II budgeted as a 4-yr term for the rate calc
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
            "nominalPath": nominal_path,   # [{fy, value ($B since term start)}]
            "gdpPath": gdp_path,           # [{fy, value (pct-point change since term start)}]
        })

    payload = {
        "meta": {
            "sources": [
                "U.S. Treasury / FRED series GFDEBTN (Federal Debt: Total Public Debt)",
                "FRED series FYGFDPUB (Debt Held by the Public)",
                "FRED series GDPA (Nominal GDP, annual)",
            ],
            "latestReadingAsOf": latest_date,
            "fyAttributionNote": "Each president is attributed FYs starting with the FY ending in their inauguration year.",
        },
        "terms": terms,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w") as f:
        json.dump(payload, f, indent=2)
    print(f"Wrote {OUT_PATH} ({len(terms)} terms)")
    for t in terms:
        print(f"  {t['name']:10} nominal +{t['nominalIncreaseT']}T  ann {t['annualizedT']}T/yr  gdpPct {t['gdpPctStart']}->{t['gdpPctEnd']} ({t['gdpPctDelta']:+}pp)  public +{t['publicIncreaseT']}T")


if __name__ == "__main__":
    build()
