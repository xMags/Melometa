"""Makes the song list and the daily run's songs from a new export, by hand every few months.

    python -m melometa_lists.rebuild --export statistics.tar.zst --release songs-2027-03

The counted songs and the artists' areas stay in the work folder. Without --export, the run starts
from the counted songs already there.
"""

import argparse
import lzma
import sys
from pathlib import Path

from melometa_lists.albums import famous_songs, original_years
from melometa_lists.artist_areas import update_areas
from melometa_lists.count_listeners import ExportError, count_export
from melometa_lists.daily_songs import pick_daily_songs
from melometa_lists.http_client import HttpClient, ServiceError, user_agent
from melometa_lists.listenbrainz import ListenBrainz
from melometa_lists.site import replace_file, to_json
from melometa_lists.song_files import (
    DAILY_SONGS_NAME,
    SONG_LIST_NAME,
    SONG_YEARS_NAME,
    write_pins,
)
from melometa_lists.song_list import make_song_list
from melometa_lists.song_table import CountedSong, format_songs, read_songs
from melometa_lists.tables import country_of_area

COUNTED_SONGS_NAME = "songs.tsv"
AREAS_NAME = "areas.json"


def main() -> None:
    options = _read_options()
    try:
        songs = _counted_songs(options.export, options.work / COUNTED_SONGS_NAME)
        listenbrainz = ListenBrainz(HttpClient(user_agent()))
        areas = update_areas(listenbrainz, songs, options.work / AREAS_NAME)
        years = original_years(listenbrainz, famous_songs(songs))
    except (ExportError, ServiceError) as problem:
        sys.exit(f"Stopped: {problem}")

    daily_songs = pick_daily_songs(songs, areas, country_of_area())
    packed_songs = lzma.compress(format_songs(daily_songs).encode(), preset=9)

    files = {
        DAILY_SONGS_NAME: packed_songs,
        SONG_LIST_NAME: make_song_list(songs),
        SONG_YEARS_NAME: to_json(years),
    }
    for name, content in files.items():
        replace_file(options.work / name, content)
        print(f"{name}: {len(content)} bytes")
    write_pins(options.release, [options.work / name for name in files])


def _counted_songs(export: Path | None, path: Path) -> list[CountedSong]:
    if export:
        replace_file(path, format_songs(count_export(export)).encode())
    if not path.exists():
        raise ExportError(f"{path} is missing; name an export with --export")

    songs = list(read_songs(path))
    print(f"{len(songs)} counted songs", flush=True)
    return songs


def _read_options() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Make the song list from a new export.")
    parser.add_argument(
        "--export", type=Path, help="the ListenBrainz statistics export, or - for a piped .tar"
    )
    parser.add_argument("--work", type=Path, default=Path("work"), help="folder to work in")
    parser.add_argument(
        "--release", required=True, help="name of the release that will hold the files"
    )
    return parser.parse_args()


if __name__ == "__main__":
    main()
