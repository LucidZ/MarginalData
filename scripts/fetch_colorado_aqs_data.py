#!/usr/bin/env python3
"""
Fetch hourly EPA AQS sample data for the Colorado air-quality diurnal-pattern
story: Denver / Boulder / Ignacio (phase 1 city set) plus Welby / Fort Collins
(I-25 corridor NO2-gradient comparison), July 2025.

Requires AQS_API_EMAIL and AQS_API_KEY in a local .env.local (gitignored) —
sign up yourself at https://aqs.epa.gov/aqsweb/documents/data_api.html, this
script never submits a signup on your behalf.

Pulls raw hourly samples (not pre-aggregated) so we can look at both the
hour-of-day average AND the day-to-day noise around it before deciding how
much smoothing the final chart needs.
"""

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
OUT_DIR = ROOT / "data" / "colorado_air_quality"

BASE_URL = "https://aqs.epa.gov/data/api/sampleData/bySite"

# param code -> human name
PARAMS = {
    "42602": "NO2",
    "44201": "O3",
    "42101": "CO",
    "88101": "PM2.5",
}

# (city, site label, state, county, site) -> list of param codes to pull
#
# NOTE: "Glenwood Springs" (Vogelaar Park, 045/0020) was the original mountain-town
# pick but turned out to be a dead monitor — registry shows close_date=None (looks
# "active") but it hasn't reported real data for ANY pollutant since 2016. Registry
# open/close dates are not a reliable proxy for live data; verify actual annualData/
# sampleData coverage before trusting a site. Replaced with Ignacio (UTE 1 site,
# 067/7001) — physically near Ignacio (~20mi SE of Durango, on the Southern Ute
# Reservation) despite being filed under the "Durango, CO" CBSA. Confirmed full
# 744-row (31 day x 24hr) July 2025 coverage for both NO2 and O3.
SITES = [
    ("Denver", "La Casa", "08", "031", "0026", ["42602", "44201", "42101", "88101"]),
    ("Boulder", "Boulder Reservoir", "08", "013", "0014", ["44201"]),
    ("Boulder", "CU-Athens", "08", "013", "1001", ["88101"]),
    ("Ignacio", "UTE 1", "08", "067", "7001", ["42602", "44201"]),
    # I-25 corridor transect (Denver's La Casa above doubles as the southern end):
    # Welby (~9mi N of downtown, Adams County) and Fort Collins/Fossil Creek
    # (~65mi N, right where CO-392 meets I-25 — picked over Fort Collins' other
    # 3 monitors because they cluster near CSU/the foothills, several miles off
    # the highway, which would break the "distance up I-25" comparability).
    ("Welby", "Welby", "08", "001", "3001", ["42602", "44201", "88101"]),
    ("Fort Collins", "Fossil Creek", "08", "069", "0015", ["42602", "44201"]),
    # Fort Collins has no PM2.5/CO monitor on the I-25 corridor itself — these two
    # are ~4mi off-corridor near the CSU campus, included at the user's choice
    # despite breaking the "all sites on I-25" comparability Fossil Creek was
    # picked to preserve for NO2/O3. Welby has NO CO monitor anywhere in Adams
    # County, so CO stays a Denver-vs-Fort-Collins-only comparison, no Welby line.
    ("Fort Collins", "CSU-Edison", "08", "069", "0009", ["88101"]),
    ("Fort Collins", "CSU-S-Mason", "08", "069", "1004", ["42101"]),
]

BDATE = "20250701"
EDATE = "20250731"


def load_env(path: Path) -> dict:
    env = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        env[key.strip()] = value.strip()
    return env


def fetch_one(email, key, state, county, site, param):
    query = urllib.parse.urlencode({
        "email": email,
        "key": key,
        "param": param,
        "bdate": BDATE,
        "edate": EDATE,
        "state": state,
        "county": county,
        "site": site,
    })
    with urllib.request.urlopen(f"{BASE_URL}?{query}", timeout=30) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    status = payload["Header"][0]["status"]
    if status != "Success":
        raise RuntimeError(f"AQS API error for param={param} site={site}: {payload['Header'][0]}")
    return payload["Data"]


def main():
    if not ENV_FILE.exists():
        raise SystemExit(f"Missing {ENV_FILE} — expected AQS_API_EMAIL/AQS_API_KEY there.")
    env = load_env(ENV_FILE)
    email, key = env["AQS_API_EMAIL"], env["AQS_API_KEY"]

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for city, site_label, state, county, site, params in SITES:
        for param in params:
            pollutant = PARAMS[param]
            print(f"Fetching {city} / {site_label} / {pollutant} ({BDATE}-{EDATE})...")
            rows = fetch_one(email, key, state, county, site, param)
            print(f"  -> {len(rows)} hourly samples")

            out_path = OUT_DIR / f"{city.lower().replace(' ', '_')}_{pollutant.lower().replace('.', '')}.json"
            out_path.write_text(json.dumps(rows, indent=2))

            time.sleep(1)  # be polite to the API

    print(f"\nDone. Raw data written to {OUT_DIR}/")


if __name__ == "__main__":
    main()
