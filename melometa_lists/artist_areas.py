"""Asks where the artists of the counted songs are from. Can be stopped and started again."""

import json
from collections.abc import Iterable
from pathlib import Path

from melometa_lists.listenbrainz import ListenBrainz, chunks
from melometa_lists.site import replace_file, to_json
from melometa_lists.song_table import CountedSong

ARTISTS_PER_REQUEST = 100
REQUESTS_PER_SAVE = 40


def update_areas(
    listenbrainz: ListenBrainz, songs: Iterable[CountedSong], path: Path
) -> dict[str, str | None]:
    """Adds the artists the file does not hold yet, the best known first."""
    areas = json.loads(path.read_bytes()) if path.exists() else {}
    missing = [artist_id for artist_id in _best_known_artists(songs) if artist_id not in areas]

    for number, part in enumerate(chunks(missing, ARTISTS_PER_REQUEST), 1):
        found = listenbrainz.artist_areas(part)
        # An artist nobody knows any more is noted too, so that the next run does not ask again.
        areas |= dict.fromkeys(part) | found
        if number % REQUESTS_PER_SAVE == 0:
            replace_file(path, to_json(areas))
            print(f"{number * ARTISTS_PER_REQUEST} of {len(missing)} artists", flush=True)

    replace_file(path, to_json(areas))
    return areas


def _best_known_artists(songs: Iterable[CountedSong]) -> list[str]:
    listeners = {}
    for song in songs:
        if song.artist_id:
            listeners[song.artist_id] = max(listeners.get(song.artist_id, 0), song.listeners)
    return sorted(listeners, key=lambda artist_id: -listeners[artist_id])
