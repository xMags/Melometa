"""Makes today's lists and puts them in the folder that goes online.

    python -m melometa_lists.daily --songs work --out public

When anything fails or looks wrong, the folder stays as it was and the exit code is not zero.
"""

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from melometa_lists.checks import CheckError, check_against_previous, check_lists
from melometa_lists.http_client import HttpClient, ServiceError, user_agent
from melometa_lists.lists import Lists, make_lists
from melometa_lists.site import SiteError, make_site, read_index, write_site
from melometa_lists.song_files import (
    DAILY_SONGS_NAME,
    SONG_LIST_NAME,
    SONG_YEARS_NAME,
    SongFileError,
    check_song_files,
)
from melometa_lists.song_table import read_songs


def main() -> None:
    options = _read_options()
    try:
        _run(options)
    except (CheckError, ServiceError, SiteError, SongFileError) as problem:
        sys.exit(f"Stopped, the lists in {options.out} stay as they were: {problem}")


def _run(options: argparse.Namespace) -> None:
    check_song_files(options.songs)
    songs = list(read_songs(options.songs / DAILY_SONGS_NAME))
    song_years = json.loads((options.songs / SONG_YEARS_NAME).read_bytes())
    song_list = (options.songs / SONG_LIST_NAME).read_bytes()
    print(f"{len(songs)} counted songs read", flush=True)

    lists = make_lists(HttpClient(user_agent()), songs, song_years, datetime.now(UTC).date())
    _print_summary(lists)
    publish(lists, song_list, options.out, options.accept_drop)


def publish(lists: Lists, song_list: bytes, folder: Path, accept_drop: bool) -> None:
    check_lists(lists, song_list)
    site = make_site(lists.daily, lists.countries, song_list)

    previous = read_index(folder)
    if previous and not accept_drop:
        check_against_previous(site.index, previous)

    write_site(folder, site)
    print(f"{len(site.files)} files written to {folder}")


def _print_summary(lists: Lists) -> None:
    daily = lists.daily
    for name in ("newReleases", "artists", "topSongs", "albums", "countries"):
        print(f"{name}: {len(daily[name])}")
    for row in daily["genres"] + daily["decades"]:
        print(f"{row['name']}: {len(row['songs'])} songs")


def _read_options() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Make today's lists.")
    parser.add_argument(
        "--songs", type=Path, default=Path("work"), help="folder with the files of the rebuild"
    )
    parser.add_argument("--out", type=Path, default=Path("public"), help="folder to write")
    parser.add_argument(
        "--accept-drop",
        action="store_true",
        help="also accept far fewer countries or far smaller files than before",
    )
    return parser.parse_args()


if __name__ == "__main__":
    main()
