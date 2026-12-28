"""Each country's lists: artists from there, by their listeners in the whole world."""

import heapq
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence

from melometa_lists.new_releases import rank_releases
from melometa_lists.one_place import few_per_artist
from melometa_lists.song_table import CountedSong

FORMAT = 1
FEWEST_ARTISTS = 20
FEWEST_SONGS = 50
FEWEST_RELEASES = 5
LONGEST_LIST = 50

# More than one hit counts for an artist's fame.
FAME_SONGS = 10

# A small country may show up to three songs of one artist rather than a short list.
SONGS_PER_ARTIST = (1, 2, 3)

# The player shows the first eight countries.
FEATURED = ("jp", "br", "ng", "kr", "in", "fr", "mx", "tr")


def make_countries(
    songs: Iterable[CountedSong], country_of_area: Mapping[str, str], releases: Sequence[dict]
) -> dict[str, dict]:
    """The lists of each country that has enough artists and songs, by country code."""
    songs_of_country = defaultdict(list)
    for song in songs:
        if country := country_of_area.get(song.area):
            songs_of_country[country].append(song)

    countries = {}
    for country in sorted(songs_of_country, key=featured_first):
        lists = _make_country(songs_of_country[country], releases)
        if lists:
            countries[country] = lists
    return countries


def featured_first(country: str) -> tuple[int, str]:
    place = FEATURED.index(country) if country in FEATURED else len(FEATURED)
    return place, country


def _make_country(songs: Sequence[CountedSong], releases: Sequence[dict]) -> dict | None:
    names = _artist_names(songs)
    different_songs = _without_same_titles(songs)
    if len(names) < FEWEST_ARTISTS or len(different_songs) < FEWEST_SONGS:
        return None

    fame = _artist_fame(songs)
    artists = sorted(names, key=lambda artist_id: -fame[artist_id])[:LONGEST_LIST]
    new_releases = rank_releases(releases, fame, LONGEST_LIST)
    return {
        "format": FORMAT,
        "newReleases": new_releases if len(new_releases) >= FEWEST_RELEASES else [],
        "artists": [{"id": artist_id, "name": names[artist_id]} for artist_id in artists],
        "topSongs": _top_songs(different_songs),
    }


def _artist_names(songs: Iterable[CountedSong]) -> dict[str, str]:
    """From each artist's best song alone: a shared song credits every artist by name."""
    best = {}
    for song in songs:
        if song.artist_count != 1:
            continue
        if song.artist_id not in best or song.listeners > best[song.artist_id].listeners:
            best[song.artist_id] = song
    return {artist_id: song.artist for artist_id, song in best.items()}


def _artist_fame(songs: Iterable[CountedSong]) -> dict[str, int]:
    listeners = defaultdict(list)
    for song in songs:
        listeners[song.artist_id].append(song.listeners)
    return {artist: sum(heapq.nlargest(FAME_SONGS, each)) for artist, each in listeners.items()}


def _without_same_titles(songs: Iterable[CountedSong]) -> list[CountedSong]:
    first = {}
    for song in songs:
        first.setdefault((song.artist_id, song.title.casefold()), song)
    return list(first.values())


def _top_songs(songs: Iterable[CountedSong]) -> list[dict]:
    ordered = sorted(songs, key=lambda song: -song.listeners)
    entries = [(song.artist_id, song.entry()) for song in ordered]
    choices = [few_per_artist(entries, each, LONGEST_LIST) for each in SONGS_PER_ARTIST]
    return max(choices, key=len)
