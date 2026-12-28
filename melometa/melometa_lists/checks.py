"""Refuses lists that look wrong, so that they never replace good ones."""

import re
from collections.abc import Iterable, Mapping
from datetime import date

from melometa_lists import genres
from melometa_lists.albums import DECADES
from melometa_lists.lists import Lists
from melometa_lists.song_list import SongListError, count_songs

# About half of what a usual day gives.
FEWEST_DAILY = {"newReleases": 30, "artists": 30, "topSongs": 25, "albums": 40}
FEWEST_DECADE_SONGS = 10
FEWEST_COUNTRIES = 40
FEWEST_COUNTRY_ARTISTS = 10
FEWEST_COUNTRY_SONGS = 20
FEWEST_LISTED_SONGS = 100_000

# Against the lists that are online now.
SMALLEST_SHARE_OF_COUNTRIES = 0.9
SMALLEST_SHARE_OF_BYTES = 0.5

ID_FIELDS = ("id", "artistId", "releaseId", "coverRelease")
TEXT_FIELDS = ("title", "artist", "name")
MUSICBRAINZ_ID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
COVER_ID = re.compile(r"[0-9]+")


class CheckError(Exception):
    """The new lists look wrong."""


def check_lists(lists: Lists, song_list: bytes) -> None:
    problems = [
        *_daily_problems(lists.daily),
        *_country_problems(lists.countries),
        *_song_list_problems(song_list),
    ]
    _stop_on(problems)


def check_against_previous(index: Mapping, previous: Mapping) -> None:
    problems = []
    countries, before = len(index["countries"]), len(previous["countries"])
    if countries < before * SMALLEST_SHARE_OF_COUNTRIES:
        problems.append(f"{countries} countries, but {before} are online")

    for name in ("daily", "songs"):
        size, size_before = index[name]["bytes"], previous[name]["bytes"]
        if size < size_before * SMALLEST_SHARE_OF_BYTES:
            problems.append(f"{name} has {size} bytes, but {size_before} are online")
    _stop_on(problems)


def _stop_on(problems: list[str]) -> None:
    if problems:
        raise CheckError("the new lists look wrong:\n- " + "\n- ".join(problems))


def _daily_problems(daily: Mapping) -> Iterable[str]:
    for name, fewest in FEWEST_DAILY.items():
        yield from _length_problems(name, daily[name], fewest)
        yield from _entry_problems(name, daily[name])
    for release in daily["newReleases"]:
        yield from _date_problems("newReleases", release)

    if len(daily["genres"]) != genres.GENRE_COUNT:
        yield f"{len(daily['genres'])} genres are long enough, not {genres.GENRE_COUNT}"
    if len(daily["decades"]) != len(DECADES):
        yield f"{len(daily['decades'])} decades, not {len(DECADES)}"

    fewest_songs = {"genres": genres.FEWEST_SONGS, "decades": FEWEST_DECADE_SONGS}
    for name, fewest in fewest_songs.items():
        for row in daily[name]:
            yield from _length_problems(row["name"], row["songs"], fewest)
            yield from _entry_problems(row["name"], row["songs"])


def _country_problems(countries: Mapping[str, Mapping]) -> Iterable[str]:
    yield from _length_problems("countries", countries, FEWEST_COUNTRIES)
    for code, lists in countries.items():
        yield from _length_problems(f"{code} artists", lists["artists"], FEWEST_COUNTRY_ARTISTS)
        yield from _length_problems(f"{code} topSongs", lists["topSongs"], FEWEST_COUNTRY_SONGS)
        for name in ("newReleases", "artists", "topSongs"):
            yield from _entry_problems(f"{code} {name}", lists[name])
        for release in lists["newReleases"]:
            yield from _date_problems(f"{code} newReleases", release)


def _song_list_problems(song_list: bytes) -> Iterable[str]:
    try:
        songs = count_songs(song_list)
    except (SongListError, ValueError) as error:
        yield f"song list: {error}"
        return
    if songs < FEWEST_LISTED_SONGS:
        yield f"song list: {songs} songs, expected at least {FEWEST_LISTED_SONGS}"


def _length_problems(name: str, items: Mapping | list, fewest: int) -> Iterable[str]:
    if len(items) < fewest:
        yield f"{name}: {len(items)} entries, expected at least {fewest}"


def _entry_problems(name: str, entries: Iterable[Mapping]) -> Iterable[str]:
    for entry in entries:
        if "id" not in entry:
            yield f"{name}: an entry without an id"
        for field in ID_FIELDS:
            if field in entry and not MUSICBRAINZ_ID.fullmatch(entry[field]):
                yield f"{name}: {entry[field]!r} is not a MusicBrainz id"
        for field in TEXT_FIELDS:
            if field in entry and not entry[field].strip():
                yield f"{name}: {entry.get('id')} has an empty {field}"
        if "cover" in entry and not COVER_ID.fullmatch(entry["cover"]):
            yield f"{name}: {entry['cover']!r} is not a cover id"


def _date_problems(name: str, release: Mapping) -> Iterable[str]:
    try:
        date.fromisoformat(release["date"])
    except (TypeError, ValueError):
        yield f"{name}: {release['date']!r} is not a date"
