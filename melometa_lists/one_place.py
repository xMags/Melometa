"""Keeps one artist from filling a list, also when a group's members have songs of their own."""

from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from typing import TypeVar

from melometa_lists.song_table import comparable_title

Item = TypeVar("Item")
Groups = Mapping[str, set[str]]


def few_per_artist(
    entries: Iterable[tuple[str, Item]], each: int, limit: int
) -> list[Item]:
    """Takes pairs of artist id and item, best first."""
    places = Counter()
    kept = []
    for artist_id, item in entries:
        if places[artist_id] >= each:
            continue
        places[artist_id] += 1
        kept.append(item)
        if len(kept) == limit:
            break
    return kept


def few_songs_per_artist(songs: Iterable[dict], each: int, limit: int) -> list[dict]:
    """Also leaves out a second recording of a song."""
    return few_per_artist(
        ((song.get("artistId", ""), song) for song in _without_second_recordings(songs)),
        each,
        limit,
    )


def one_place_each(
    entries: Iterable[Item], artist_of: Callable[[Item], str], groups: Groups
) -> list[Item]:
    """Leaves out an entry whose artist, group, fellow member or solo member has a place."""
    placed = set()
    kept = []
    for entry in entries:
        family = _family(artist_of(entry), groups)
        if placed & family:
            continue
        placed |= family
        kept.append(entry)
    return kept


def one_artist_per_family(songs: Iterable[dict], groups: Groups) -> list[dict]:
    """Like one_place_each, but an artist who has a place keeps all songs.

    A short country list may hold two or three songs of one artist.
    """
    placed = {}
    kept = []
    for song in songs:
        artist_id = artist_of_song(song)
        family = _family(artist_id, groups)
        if any(placed.get(member, artist_id) != artist_id for member in family):
            continue
        placed |= dict.fromkeys(family, artist_id)
        kept.append(song)
    return kept


def artist_of_song(song: dict) -> str:
    """A song without a known artist stands for itself."""
    return song.get("artistId") or song["id"]


def _family(artist_id: str, groups: Groups) -> set[str]:
    return {artist_id} | groups.get(artist_id, set())


def _without_second_recordings(songs: Iterable[dict]) -> Iterable[dict]:
    seen = set()
    for song in songs:
        key = (song.get("artistId"), comparable_title(song["title"]))
        if key not in seen:
            seen.add(key)
            yield song
