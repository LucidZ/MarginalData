"""Interest paid on inherited debt, and crisis-year concentration -- both
feed the Act 3 close beat."""

from .presidents import PRESIDENTS

CRISIS4_FYS = [2008, 2009, 2020, 2021]  # broader 4-year concentration stat (differs
# from the 3-year {2009,2020,2021} crisis-exclusion fork -- FY2008 is included
# here because this stat is about *where the money went*, not a symmetric
# binary toggle for the specification curve).


def interest_share(gross, interest):
    """Interest outlays during a term / that term's total nominal debt
    increase -- how much of "their" debt growth was just paying interest on
    debt they inherited, not new borrowing they chose."""
    out = []
    for name, party, fy_start, fy_end in PRESIDENTS:
        if fy_end is None:
            continue  # ongoing term: not a fair full-term comparison
        total_interest = sum(interest.get(y, 0) for y in range(fy_start, fy_end + 1)) / 1e6
        debt_incr = (gross[fy_end] - gross[fy_start - 1]) / 1000
        if debt_incr <= 0:
            continue
        out.append({
            "name": name,
            "party": party,
            "interestT": round(total_interest, 3),
            "debtIncreaseT": round(debt_incr, 2),
            "sharePct": round(total_interest / debt_incr * 100, 1),
        })
    out.sort(key=lambda r: r["sharePct"], reverse=True)
    return out


def crisis_concentration(gross, nominal_delta):
    total_since_1970 = sum(d for y, d in nominal_delta.items() if y >= 1970)
    crisis_total = sum(nominal_delta[y] for y in CRISIS4_FYS if y in nominal_delta)
    by_party = {"R": 0.0, "D": 0.0}
    party_of_fy = {2008: "R", 2009: "D", 2020: "R", 2021: "D"}  # Bush 43, Obama, Trump, Biden
    for y in CRISIS4_FYS:
        if y in nominal_delta:
            by_party[party_of_fy[y]] += nominal_delta[y]
    return {
        "years": CRISIS4_FYS,
        "totalT": round(crisis_total / 1000, 2),
        "totalSince1970T": round(total_since_1970 / 1000, 2),
        "pctOfTotal": round(crisis_total / total_since_1970 * 100, 1),
        "byPartyT": {k: round(v / 1000, 2) for k, v in by_party.items()},
        "perYear": {y: round(nominal_delta[y] / 1000, 2) for y in CRISIS4_FYS if y in nominal_delta},
    }
