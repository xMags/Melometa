"""Makes the folder from lists that already exist as files, without asking any service.

    python -m melometa_lists.assemble --daily lists/daily.json --songs songs.bin

Expects each country's lists beside the daily file, as daily-<country code>.json.
"""

import argparse
import json
from pathlib import Path

from melometa_lists.site import make_site, write_site


def main() -> None:
    options = _read_options()
    daily = json.loads(options.daily.read_bytes())
    countries = {
        country["code"]: json.loads(_country_file(options.daily, country["code"]).read_bytes())
        for country in daily["countries"]
    }

    site = make_site(daily, countries, options.songs.read_bytes())
    write_site(options.out, site)
    print(f"{len(site.index['countries'])} countries written to {options.out}")


def _read_options() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Make the folder from finished list files.")
    parser.add_argument("--daily", type=Path, required=True, help="the finished daily lists")
    parser.add_argument("--songs", type=Path, required=True, help="the packed song list")
    parser.add_argument("--out", type=Path, default=Path("public"), help="folder to write")
    return parser.parse_args()


def _country_file(daily: Path, code: str) -> Path:
    return daily.with_name(f"{daily.stem}-{code}{daily.suffix}")


if __name__ == "__main__":
    main()
