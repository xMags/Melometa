"""The files made by the rebuild. The daily run accepts only the ones named in the data folder."""

import hashlib
import json
from collections.abc import Iterable
from pathlib import Path

from melometa_lists.tables import DATA_FOLDER

DAILY_SONGS_NAME = "daily-songs.tsv.xz"
SONG_LIST_NAME = "songs.bin"
SONG_YEARS_NAME = "song-years.json"
PINS = DATA_FOLDER / "song_files.json"


class SongFileError(Exception):
    """A file of the rebuild is missing or is not the expected one."""


def check_song_files(folder: Path, pins: Path = PINS) -> None:
    for name, digest in json.loads(pins.read_bytes())["sha256"].items():
        path = folder / name
        if not path.is_file():
            raise SongFileError(f"{path} is missing")
        if _sha256(path) != digest:
            raise SongFileError(f"{path} is not the file named in {pins.name}")


def write_pins(release: str, files: Iterable[Path], pins: Path = PINS) -> None:
    value = {"release": release, "sha256": {path.name: _sha256(path) for path in files}}
    pins.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8", newline="\n")


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
