"""Small made-up songs and lists for the tests."""

from melometa_lists.lists import Lists
from melometa_lists.song_table import CountedSong

TODAY = "2027-01-02"


def make_id(number: int) -> str:
    return f"{number:08x}-0000-4000-8000-000000000000"


def make_song(number: int, **changes) -> CountedSong:
    values = {
        "id": make_id(number),
        "listeners": 100,
        "title": f"Song {number}",
        "artist": f"Artist {number}",
        "album": f"Album {number}",
        "cover": str(number + 1),
        "cover_release_id": make_id(number + 100_000),
        "release_id": make_id(number + 200_000),
        "artist_id": make_id(number + 300_000),
        "artist_count": 1,
        "area": "",
    }
    return CountedSong(**(values | changes))


def make_release(number: int, artist_id: str, kind: str = "Album") -> dict:
    return {
        "release_group_mbid": make_id(number),
        "release_group_primary_type": kind,
        "release_group_secondary_type": None,
        "release_name": f"Release {number}",
        "release_date": TODAY,
        "artist_credit_name": "Someone",
        "artist_mbids": [artist_id],
        "caa_id": number + 1,
        "caa_release_mbid": make_id(number + 1),
    }


def make_good_lists(country_count: int = 50) -> Lists:
    songs = [make_song(number).entry() for number in range(50)]
    artists = [{"id": song["artistId"], "name": song["artist"]} for song in songs]
    releases = [{**song, "date": TODAY, "kind": "album"} for song in songs]
    codes = [chr(97 + number // 26) + chr(97 + number % 26) for number in range(country_count)]
    country = {"format": 1, "newReleases": [], "artists": artists, "topSongs": songs}
    row = {"id": "row", "name": "Row", "songs": songs}

    daily = {
        "format": 1,
        "made": TODAY,
        "newReleases": releases,
        "artists": artists,
        "topSongs": songs,
        "genres": [row] * 8,
        "countries": [{"code": code, "artists": artists[:3]} for code in codes],
        "albums": songs,
        "decades": [row] * 4,
    }
    return Lists(daily, {code: country for code in codes})
