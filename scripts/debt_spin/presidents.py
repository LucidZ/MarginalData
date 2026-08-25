"""Presidents and Congress-control reference tables.

Fiscal-year attribution convention (matches the viral "debt by president"
chart's own stated footnote, and v1): a president is attributed every fiscal
year starting with the FY that *ends* in their inauguration/swearing-in year,
through the FY ending in their successor's inauguration year minus one. This
is itself a disputed editorial choice -- exposing it is one of the story's
own beats (Fork 2), not an oversight.
"""

# name,      party, first attributed FY, last attributed FY (None = ongoing)
PRESIDENTS = [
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

PARTY_OF = {name: party for name, party, _fs, _fe in PRESIDENTS}


def party_by_fy(latest_complete_fy):
    """{fiscal_year: (president_name, party)} for every FY 1969..latest_complete_fy
    (inclusive), extending the ongoing Trump II term through that year."""
    out = {}
    for name, party, fs, fe in PRESIDENTS:
        end = fe if fe is not None else latest_complete_fy
        for y in range(fs, end + 1):
            out[y] = (name, party)
    return out


# ─── House / Senate control by calendar year, 1969-2026 ────────────────────
#
# Convention (hand-coded, approximates the true FY offset): a fiscal year FY
# runs Oct(FY-1)-Sep(FY), so "January of FY" unambiguously means January of
# calendar year FY. We use whichever Congress was seated as of *that* January
# to represent control for the *entire* fiscal year. That covers 9 of the
# FY's 12 months correctly (Jan-Sep) and misattributes Oct-Dec of the prior
# calendar year to the new Congress's control -- a real approximation, but
# the only tractable single-valued mapping (new Congresses seat in January,
# not October).
#
# This mapping is not a shortcut around the June 2001 Jeffords switch -- it's
# the same rule applied consistently. Jim Jeffords left the GOP caucus in
# June 2001, flipping Senate control from R to D mid-Congress. As of January
# 2001 the Senate was still R (50-50, VP Cheney tiebreak), so FY2001 reads
# R/R under this rule. As of January 2002 the switch had already happened, so
# FY2002 reads R/D. No special case needed -- the rule already does the right
# thing here.
#
# Verified downstream: this table reproduces every trifecta figure in the
# build spec (D trifecta $8.42T/10yr, R trifecta $6.53T/8yr, D pres + R
# Congress -0.77pp/yr) computed independently from raw FRED debt/GDP data.
_CONTROL_BLOCKS = [
    (range(1969, 1981), "D", "D"),  # 91st-96th: Nixon/Ford/Carter
    (range(1981, 1987), "D", "R"),  # 97th-99th: Senate flips R, 1980 election
    (range(1987, 1995), "D", "D"),  # 100th-103rd: Senate flips back D, 1986
    (range(1995, 2001), "R", "R"),  # 104th-106th: Gingrich revolution, 1994
    ([2001], "R", "R"),             # 107th as of Jan 2001, pre-Jeffords
    ([2002], "R", "D"),             # as of Jan 2002, post-Jeffords (Jun 2001)
    (range(2003, 2007), "R", "R"),  # 108th-109th: R regain Senate, 2002
    (range(2007, 2011), "D", "D"),  # 110th-111th: D win both, 2006
    (range(2011, 2015), "R", "D"),  # 112th-113th: R win House, 2010
    (range(2015, 2019), "R", "R"),  # 114th-115th: R win Senate, 2014
    (range(2019, 2021), "D", "R"),  # 116th: D win House, 2018
    (range(2021, 2023), "D", "D"),  # 117th: D win Senate (GA runoffs), 2020
    (range(2023, 2025), "R", "D"),  # 118th: R win House, 2022
    (range(2025, 2027), "R", "R"),  # 119th: R hold both, 2024
]

CONTROL = {}
for _years, _house, _senate in _CONTROL_BLOCKS:
    for _y in _years:
        CONTROL[_y] = (_house, _senate)


def congress_party(fy):
    """('D'|'R'|'split', house, senate) for a fiscal year, or None if out of range."""
    hs = CONTROL.get(fy)
    if hs is None:
        return None
    house, senate = hs
    party = house if house == senate else "split"
    return party, house, senate
