"""Makes all lists from the counted songs and today's answers of the services."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from melometa_lists import albums, chart, genres, tables
from melometa_lists.countries import make_countries
from melometa_lists.genres import FEWEST_LISTENERS
from melometa_lists.http_client import HttpClient
from melometa_lists.listenbrainz import ListenBrainz
from melometa_lists.new_releases import rank_releases
from melometa_lists.one_place import Groups, one_artist_per_family, one_place_each
from melometa_lists.song_table import CountedSong
from melometa_lists.wikidata import groups_of_artists

FORMAT = 1
RELEASE_DAYS = 21
COUNTRY_RELEASE_DAYS = 45
LEADING_ARTISTS = 3


@dataclass(frozen=True)
class Lists:
    daily: dict
    countries: dict[str, dict]


def make_lists(
    client: HttpClient,
    songs: Sequence[CountedSong],
    song_years: Mapping[str, int],
    today: date,
) -> Lists:
    listenbrainz = ListenBrainz(client)
    releases = listenbrainz.new_releases(COUNTRY_RELEASE_DAYS)
    world = _make_world(listenbrainz, songs, _since(releases, today - timedelta(RELEASE_DAYS)))
    countries = make_countries(songs, tables.country_of_area(), releases)
    popular_albums = albums.album_entries(listenbrainz.popular_albums())
    famous_songs = albums.famous_songs(songs)

    artist_ids = _artist_ids([world, *countries.values()], [*popular_albums, *famous_songs])
    groups = groups_of_artists(client, artist_ids)
    countries = {code: _one_place_per_group(lists, groups) for code, lists in countries.items()}

    daily = {
        "format": FORMAT,
        "made": today.isoformat(),
        **_one_place_per_group(world, groups),
        "countries": _leading_artists(countries),
        "albums": albums.make_albums(popular_albums, groups),
        "decades": albums.make_decades(famous_songs, song_years, groups),
    }
    return Lists(daily, countries)


def _since(releases: Iterable[dict], first_day: date) -> list[dict]:
    return [release for release in releases if release["release_date"] >= first_day.isoformat()]


def _make_world(
    listenbrainz: ListenBrainz, songs: Sequence[CountedSong], releases: Sequence[dict]
) -> dict:
    return {
        "newReleases": rank_releases(releases, _best_listeners(songs)),
        "artists": chart.chart_artists(listenbrainz.month_artists()),
        "topSongs": chart.chart_songs(listenbrainz.month_songs()),
        "genres": genres.make_genres(
            tables.read_table("genres.json"), songs, listenbrainz.popular_songs_tagged
        ),
    }


def _best_listeners(songs: Iterable[CountedSong]) -> dict[str, int]:
    """The listeners of each artist's best song."""
    best = {}
    for song in songs:
        if song.listeners >= FEWEST_LISTENERS:
            best[song.artist_id] = max(best.get(song.artist_id, 0), song.listeners)
    return best


def _artist_ids(all_lists: Iterable[Mapping], entries: Iterable[Mapping]) -> set[str]:
    artist_ids = {entry["artistId"] for entry in entries if entry.get("artistId")}
    for lists in all_lists:
        artist_ids |= {artist["id"] for artist in lists["artists"]}
        artist_ids |= {song["artistId"] for song in lists["topSongs"] if song.get("artistId")}
    return artist_ids


def _one_place_per_group(lists: dict, groups: Groups) -> dict:
    return {
        **lists,
        "artists": one_place_each(lists["artists"], lambda artist: artist["id"], groups),
        "topSongs": one_artist_per_family(lists["topSongs"], groups),
    }


def _leading_artists(countries: Mapping[str, dict]) -> list[dict]:
    return [
        {"code": code, "artists": lists["artists"][:LEADING_ARTISTS]}
        for code, lists in countries.items()
    ]
