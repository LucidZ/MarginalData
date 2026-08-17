#!/usr/bin/env python3
"""
Fetch EPA AQS annual summary data for the long-term NO2/PM2.5 trend story:
Los Angeles (North Main Street, downtown-adjacent, one of the longest-running
trend sites in the US) vs. El Rio (small unincorporated farming community on
the Oxnard Plain, Ventura County) — a city/rural pair in SoCal, not Colorado.

Uses annualData/bySite (pre-computed yearly stats), not raw hourly samples —
one call per year per site/pollutant since AQS caps date ranges at 1 year.

Requires AQS_API_EMAIL and AQS_API_KEY in .env.local (gitignored).

NOTE on registry vs. real data (recurring gotcha this project — see
project memory): registry open_date said El Rio's NO2 monitor opened
1980-01-01, but the first year with real annualData is 1985. Always the
verified real start, not the registry claim.
"""

import json
import subprocess
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
OUT_DIR = ROOT / "data" / "la_air_quality"

BASE_URL = "https://aqs.epa.gov/data/api/annualData/bySite"

# (label, state, county, site, param_code, pollutant_name, first_real_year)
SITES = [
    ("la_no2", "06", "037", "1103", "42602", "NO2", 1980),
    ("la_pm25", "06", "037", "1103", "88101", "PM2.5", 1999),
    ("elrio_no2", "06", "111", "3001", "42602", "NO2", 1985),
    ("elrio_pm25", "06", "111", "3001", "88101", "PM2.5", 1999),
]

LAST_YEAR = 2025


def load_env(path: Path) -> dict:
    env = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        env[key.strip()] = value.strip()
    return env


def fetch_year(email, key, state, county, site, param, year, attempts=3):
    # NOTE: plain urllib.request took ~15s/call in this sandbox even though an
    # identical curl call takes ~1s (likely IPv6-first resolution stalling
    # before falling back) — shelling out to curl instead of using urllib.
    query = urllib.parse.urlencode({
        "email": email, "key": key, "param": param,
        "bdate": f"{year}0101", "edate": f"{year}1231",
        "state": state, "county": county, "site": site,
    })
    url = f"{BASE_URL}?{query}"
    last_err = None
    for attempt in range(1, attempts + 1):
        t0 = time.time()
        try:
            result = subprocess.run(
                ["curl", "-sS", "-m", "15", url],
                capture_output=True, text=True, timeout=20, check=True,
            )
            payload = json.loads(result.stdout)
            elapsed = time.time() - t0
            status = payload["Header"][0]["status"]
            if status == "No data matched your selection":
                print(f"    {year}: no data ({elapsed:.1f}s)", flush=True)
                return []
            if status != "Success":
                raise RuntimeError(f"AQS API error: {payload['Header'][0]}")
            print(f"    {year}: {len(payload['Data'])} records ({elapsed:.1f}s)", flush=True)
            return payload["Data"]
        except Exception as e:
            elapsed = time.time() - t0
            last_err = e
            print(f"    {year}: attempt {attempt} failed after {elapsed:.1f}s ({e}), retrying...", flush=True)
    raise RuntimeError(f"Gave up on {year} param={param} after {attempts} attempts: {last_err}")


def main():
    if not ENV_FILE.exists():
        raise SystemExit(f"Missing {ENV_FILE} — expected AQS_API_EMAIL/AQS_API_KEY there.")
    env = load_env(ENV_FILE)
    email, key = env["AQS_API_EMAIL"], env["AQS_API_KEY"]

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for label, state, county, site, param, pollutant, first_year in SITES:
        print(f"Fetching {label} ({pollutant}, {first_year}-{LAST_YEAR})...", flush=True)
        all_rows = []
        for year in range(first_year, LAST_YEAR + 1):
            rows = fetch_year(email, key, state, county, site, param, year)
            all_rows.extend(rows)
            time.sleep(0.2)
        print(f"  -> {len(all_rows)} raw records across {LAST_YEAR - first_year + 1} years", flush=True)

        out_path = OUT_DIR / f"{label}_annual.json"
        out_path.write_text(json.dumps(all_rows, indent=2))

    print(f"\nDone. Raw data written to {OUT_DIR}/")


if __name__ == "__main__":
    main()
