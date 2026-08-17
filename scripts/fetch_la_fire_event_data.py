#!/usr/bin/env python3
"""
Fetch hourly EPA AQS sample data for LA's January 2025 Palisades/Eaton fire
smoke event, at the same long-running site used for the decades trend
(Los Angeles - North Main Street, state=06 county=037 site=1103).

Full month of January 2025 — covers baseline days before the fires started
(Jan 7), the worst smoke (Jan 8-9, per published research), and the
clearing-out period after, giving both a "week" and a "day" zoom-in view
from one pull.

Uses curl via subprocess, not urllib — urllib measured ~15x slower than
curl for identical requests in this sandbox (see fetch_la_elrio_annual_data.py
for the same fix). Requires AQS_API_EMAIL/AQS_API_KEY in .env.local.
"""

import json
import subprocess
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
OUT_DIR = ROOT / "data" / "la_air_quality"

BASE_URL = "https://aqs.epa.gov/data/api/sampleData/bySite"

BDATE, EDATE = "20250101", "20250131"

# (label, county, site, param, pollutant)
# NO2 stays at North Main St (same site as the decades trend, hourly there).
# PM2.5 moves to Signal Hill (~19mi south, near Long Beach) — North Main St's
# only continuous PM2.5 instrument (BAM) was decommissioned in 2022; its
# remaining PM2.5 monitor is a once-daily FRM sampler, no intraday curve
# possible. Signal Hill's BAM (opened 2022-04-01) is the nearest site with
# real continuous hourly PM2.5 confirmed live for Jan 2025.
FETCHES = [
    ("la_jan2025_no2", "037", "1103", "42602", "NO2"),
    ("la_jan2025_pm25_hourly", "037", "4009", "88101", "PM2.5"),
]
STATE = "06"


def load_env(path: Path) -> dict:
    env = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        env[key.strip()] = value.strip()
    return env


def fetch(email, key, county, site, param, attempts=3):
    query = urllib.parse.urlencode({
        "email": email, "key": key, "param": param,
        "bdate": BDATE, "edate": EDATE,
        "state": STATE, "county": county, "site": site,
    })
    url = f"{BASE_URL}?{query}"
    last_err = None
    for attempt in range(1, attempts + 1):
        try:
            result = subprocess.run(
                ["curl", "-sS", "-m", "20", url],
                capture_output=True, text=True, timeout=25, check=True,
            )
            payload = json.loads(result.stdout)
            status = payload["Header"][0]["status"]
            if status != "Success":
                raise RuntimeError(f"AQS API error: {payload['Header'][0]}")
            return payload["Data"]
        except Exception as e:
            last_err = e
            print(f"  attempt {attempt} failed ({e}), retrying...", flush=True)
    raise RuntimeError(f"Gave up on param={param} after {attempts} attempts: {last_err}")


def main():
    if not ENV_FILE.exists():
        raise SystemExit(f"Missing {ENV_FILE} — expected AQS_API_EMAIL/AQS_API_KEY there.")
    env = load_env(ENV_FILE)
    email, key = env["AQS_API_EMAIL"], env["AQS_API_KEY"]

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for label, county, site, param, pollutant in FETCHES:
        print(f"Fetching {label} ({pollutant}, {BDATE}-{EDATE})...", flush=True)
        rows = fetch(email, key, county, site, param)
        print(f"  -> {len(rows)} hourly samples", flush=True)
        out_path = OUT_DIR / f"{label}.json"
        out_path.write_text(json.dumps(rows, indent=2))
        time.sleep(0.3)

    print(f"\nDone. Raw data written to {OUT_DIR}/")


if __name__ == "__main__":
    main()
