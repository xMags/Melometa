"""Picks the few counted songs that the daily run needs, so that it has little to download."""

import heapq
from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import replace

from melometa_lists.countries import FAME_SONGS
from melometa_lists.genres import FEWEST_LISTENERS
from melometa_lists.song_table import CountedSong


def pick_daily_songs(
    songs: Sequence[CountedSong],
    areas: Mapping[str, str | None],
    country_of_area: Mapping[str, str],
) -> list[CountedSong]:
    """Keeps the order of the songs and notes the area of artists whose country is known."""
    placed = {artist: area for artist, area in areas.items() if area in country_of_area}
    needed = _songs_for_countries(songs, placed)
    return [
        replace(song, area=placed.get(song.artist_id, ""))
        for song in songs
        if song.listeners >= FEWEST_LISTENERS or song.id in needed
    ]


def _songs_for_countries(songs: Sequence[CountedSong], placed: Mapping[str, str]) -> set[str]:
    """The songs that decide an artist's fame, and the one that gives the artist's name."""
    by_artist = defaultdict(list)
    for song in songs:
        if song.artist_id in placed:
            by_artist[song.artist_id].append(song)

    needed = set()
    for artist_songs in by_artist.values():
        best = heapq.nlargest(FAME_SONGS, artist_songs, key=_listeners)
        alone = [song for song in artist_songs if song.artist_count == 1]
        needed |= {song.id for song in best + heapq.nlargest(1, alone, key=_listeners)}
    return needed


def _listeners(song: CountedSong) -> int:
    return song.listeners
