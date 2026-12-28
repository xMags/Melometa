"""Reads the tables in the data folder."""

import json
from pathlib import Path

DATA_FOLDER = Path(__file__).parent / "data"


def country_of_area() -> dict[str, str]:
    """The country code for each country name and for the places artists are often listed under.

    Names that several places share are not in the tables. That includes Georgia: the country and
    the US state look the same here.
    """
    areas = {}
    for table in ("country_places.json", "country_names.json"):
        for code, names in read_table(table).items():
            areas |= dict.fromkeys(names, code)
    return areas


def read_table(name: str):
    return json.loads((DATA_FOLDER / name).read_bytes())
