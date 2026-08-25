"""Trifecta ("who controlled the whole government") analysis -- the Act 3
escape-attempt beat.

Only *complete* fiscal years are counted (a FY needs a July-01 GFDEBTN
reading, i.e. FY-end data, to have a value at all) -- the in-progress
current FY is excluded automatically because it simply isn't a key in the
gross-debt series yet.
"""

from .presidents import PARTY_OF, congress_party, party_by_fy

CRISIS_FYS = {2009, 2020, 2021}


def trifecta_years(gross):
    """{fy: (president_party, congress_party)} for every complete FY where
    all three of president/House/Senate share one party."""
    latest_complete_fy = max(gross.keys())
    pres_by_fy = party_by_fy(latest_complete_fy)
    out = {}
    for fy, (_name, ppar) in pres_by_fy.items():
        if fy not in gross:
            continue
        cp = congress_party(fy)
        if cp is None:
            continue
        cparty, _house, _senate = cp
        if cparty == ppar:
            out[fy] = ppar
    return out


def _stat(years, delta, pct_delta):
    total = sum(delta[y] for y in years if y in delta)
    n = len(years)
    pp_total = sum(pct_delta[y] for y in years if y in pct_delta)
    return {
        "years": sorted(years),
        "n": n,
        "totalT": round(total / 1000, 2),
        "perYearT": round(total / 1000 / n, 3) if n else None,
        "pctGdpPerYr": round(pp_total / n, 2) if n else None,
    }


def trifecta_summary(gross, series):
    tf = trifecta_years(gross)
    d_years = [y for y, p in tf.items() if p == "D"]
    r_years = [y for y, p in tf.items() if p == "R"]
    delta, pct_delta = series["nominal"], series["pctGdp"]

    d_ex = [y for y in d_years if y not in CRISIS_FYS]
    r_ex = [y for y in r_years if y not in CRISIS_FYS]

    return {
        "d": _stat(d_years, delta, pct_delta),
        "r": _stat(r_years, delta, pct_delta),
        "dExCrisis": _stat(d_ex, delta, pct_delta),
        "rExCrisis": _stat(r_ex, delta, pct_delta),
    }


def config_breakdown(gross, series):
    """Average pp-of-GDP/yr added under each of the 4 (president party,
    congress party) configurations, restricted to complete FYs. Surfaces
    which single configuration -- if any -- ever reduced debt/GDP on
    average."""
    latest_complete_fy = max(gross.keys())
    pres_by_fy = party_by_fy(latest_complete_fy)
    pct_delta = series["pctGdp"]

    buckets = {}
    for fy in gross:
        if fy not in pres_by_fy:
            continue
        _name, ppar = pres_by_fy[fy]
        cp = congress_party(fy)
        if cp is None:
            continue
        cparty, _h, _s = cp
        if cparty == "split":
            continue
        buckets.setdefault((ppar, cparty), []).append(fy)

    out = []
    for (ppar, cparty), years in buckets.items():
        avg = sum(pct_delta[y] for y in years if y in pct_delta) / len(years)
        out.append({
            "presidentParty": ppar,
            "congressParty": cparty,
            "years": sorted(years),
            "n": len(years),
            "pctGdpPerYr": round(avg, 2),
        })
    out.sort(key=lambda r: r["pctGdpPerYr"])
    return out
