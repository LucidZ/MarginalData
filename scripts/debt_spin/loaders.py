"""Raw FRED CSV loaders for the DebtSpin data pipeline.

All raw CSVs live in data/debt_spin/raw/ (gitignored). Re-fetch any missing
file with:
  https://fred.stlouisfed.org/graph/fredgraph.csv?id=<SERIES>

Series used:
  GFDEBTN      Federal Debt: Total Public Debt (gross), quarterly, $ millions.
  FYGFDPUB     Debt Held by the Public, annual, $ billions.
  GDPA         Nominal GDP, annual (calendar year), $ billions.
  NGDPPOT      Nominal potential GDP, quarterly, $ billions.
  FYOINT       Federal interest outlays, annual, $ millions.
  FYFRGDA188S  Federal receipts, % of GDP, annual.
  FYONGDA188S  Federal outlays, % of GDP, annual.
"""

import csv


def _rows(path):
    with open(path) as f:
        r = csv.reader(f)
        next(r)  # header
        for row in r:
            if len(row) < 2 or row[1] in (".", ""):
                continue
            yield row[0], row[1]


def load_gross_debt_fyend(path):
    """GFDEBTN quarterly -> {fiscal_year: $billions at FY-end (Sept 30)}.

    FRED labels each quarterly row by the *start* of the quarter, but the
    value is the stock at the quarter's *last* day. The row dated
    "YYYY-07-01" (Q3: Jul-Sep) is therefore the fiscal-year-end reading.
    Verified: 2000-07-01 -> $5,674,179M matches the published $5.674T
    end-of-FY2000 figure.
    """
    out = {}
    for date, val in _rows(path):
        y, m, _d = date.split("-")
        if m == "07":
            out[int(y)] = float(val) / 1000.0  # $millions -> $billions
    return out


def latest_reading(path):
    """Most recent available quarterly gross-debt reading, whatever its as-of date."""
    latest_date, latest_val = None, None
    for date, val in _rows(path):
        latest_date, latest_val = date, float(val) / 1000.0
    return latest_date, latest_val


def load_annual_fyend(path):
    """Annual series already dated YYYY-09-30 (FY-end) -> {fiscal_year: value}.

    Used as-is (no unit conversion) for FYGFDPUB ($B), FYOINT ($M),
    FYFRGDA188S / FYONGDA188S (% of GDP).
    """
    out = {}
    for date, val in _rows(path):
        y, _m, _d = date.split("-")
        out[int(y)] = float(val)
    return out


def load_gdp_annual(path):
    """GDPA / NGDPPOT annual (calendar year) -> {year: $billions}."""
    out = {}
    for date, val in _rows(path):
        out[int(date.split("-")[0])] = float(val)
    return out
