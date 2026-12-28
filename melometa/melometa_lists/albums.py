"""The most played albums of all time, and the best-known songs of each decade."""

import heapq
from collections.abc import Iterable, Mapping, Sequence

from melometa_lists.listenbrainz import ListenBrainz
from melometa_lists.one_place import Groups, artist_of_song, one_place_each
from melometa_lists.song_table import CountedSong

FAMOUS_SONGS = 3000
DECADE_SONGS = 50
DECADES = {1970: "70s", 1980: "80s", 1990: "90s", 2000: "2000s"}


def album_entries(albums: Iterable[dict]) -> list[dict]:
    """Still with each album's artist id, which make_albums needs."""
    return [
        {
            "id": album["release_group_mbid"],
            "artistId": album["artist_mbids"][0],
            "title": album["release_group_name"],
            "artist": album["artist_name"],
            "coverRelease": album["caa_release_mbid"],
            "cover": str(album["caa_id"]),
        }
        for album in albums
        if album.get("release_group_mbid") and album.get("artist_mbids") and album.get("caa_id")
    ]


def make_albums(entries: Iterable[dict], groups: Groups) -> list[dict]:
    kept = one_place_each(entries, artist_of_song, groups)
    return [_without_artist_id(album) for album in kept]


def famous_songs(songs: Iterable[CountedSong]) -> list[dict]:
    best = heapq.nlargest(FAMOUS_SONGS, songs, key=lambda song: song.listeners)
    return [song.entry() for song in best]


def original_years(listenbrainz: ListenBrainz, songs: Iterable[dict]) -> dict[str, int]:
    """Each song's year: when its album first came out, not the edition it was counted on."""
    albums = listenbrainz.albums_of_songs([song["id"] for song in songs])
    years = listenbrainz.first_years(sorted(set(albums.values())))
    return {song_id: years[album] for song_id, album in albums.items() if album in years}


def make_decades(
    songs: Sequence[dict], years: Mapping[str, int], groups: Groups
) -> list[dict]:
    """Takes the songs best first."""
    decades = []
    for start, name in DECADES.items():
        of_decade = [song for song in songs if years.get(song["id"], 0) // 10 * 10 == start]
        best = one_place_each(of_decade, artist_of_song, groups)[:DECADE_SONGS]
        decades.append({"id": f"{start}s", "name": name, "songs": best})
    return decades


def _without_artist_id(album: dict) -> dict:
    return {name: value for name, value in album.items() if name != "artistId"}
