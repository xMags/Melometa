"""The questions this project asks ListenBrainz. https://listenbrainz.readthedocs.io"""

from collections.abc import Iterator, Sequence
from urllib.parse import urlencode

from melometa_lists.http_client import HttpClient

ADDRESS = "https://api.listenbrainz.org/1"
CHART_SONGS = 1000
CHART_PAGE = 100
MONTH_ARTISTS = 60
POPULAR_ALBUMS = 100
TAG_SONGS = 1000
SONGS_PER_REQUEST = 1000
# With 100 at once and their editions included, the service often answered 502.
ALBUMS_PER_REQUEST = 50

RELEASE_KINDS = ("Album", "EP", "Single")


class ListenBrainz:
    def __init__(self, client: HttpClient):
        self._client = client

    def month_songs(self) -> list[dict]:
        songs = []
        for offset in range(0, CHART_SONGS, CHART_PAGE):
            page = self._get(
                "/stats/sitewide/recordings", range="month", count=CHART_PAGE, offset=offset
            )
            songs += page["payload"]["recordings"]
        return songs

    def month_artists(self) -> list[dict]:
        page = self._get("/stats/sitewide/artists", range="month", count=MONTH_ARTISTS)
        return page["payload"]["artists"]

    def popular_albums(self) -> list[dict]:
        page = self._get("/stats/sitewide/release-groups", range="all_time", count=POPULAR_ALBUMS)
        return page["payload"]["release_groups"]

    def new_releases(self, days: int) -> list[dict]:
        """New albums, EPs and singles with a cover; no live albums, remixes or compilations."""
        page = self._get(
            "/explore/fresh-releases/", days=days, future="false", sort="release_date"
        )
        return [release for release in page["payload"]["releases"] if _is_wanted(release)]

    def popular_songs_tagged(self, tag: str) -> list[str]:
        """Song ids from the most popular fifth of the songs with this tag."""
        found = self._get("/lb-radio/tags", tag=tag, pop_begin=80, pop_end=100, count=TAG_SONGS)
        return [song["recording_mbid"] for song in found]

    def albums_of_songs(self, song_ids: Sequence[str]) -> dict[str, str]:
        """The album (release group) of each song."""
        albums = {}
        for part in chunks(song_ids, SONGS_PER_REQUEST):
            body = {"recording_mbids": part, "inc": "release"}
            found = self._client.post_json(f"{ADDRESS}/metadata/recording/", body)
            for song_id, details in found.items():
                if album := (details.get("release") or {}).get("release_group_mbid"):
                    albums[song_id] = album
        return albums

    def first_years(self, album_ids: Sequence[str]) -> dict[str, int]:
        """The year each album first came out, whatever edition a song was counted on."""
        years = {}
        for part in chunks(album_ids, ALBUMS_PER_REQUEST):
            found = self._get("/metadata/release_group/", release_group_mbids=",".join(part))
            for album_id, details in found.items():
                date = (details.get("release_group") or {}).get("date") or ""
                if date[:4].isdigit():
                    years[album_id] = int(date[:4])
        return years

    def artist_areas(self, artist_ids: Sequence[str]) -> dict[str, str | None]:
        found = self._get("/metadata/artist/", artist_mbids=",".join(artist_ids))
        return {artist["artist_mbid"]: artist.get("area") for artist in found}

    def _get(self, path: str, **parameters: object):
        return self._client.get_json(f"{ADDRESS}{path}?{urlencode(parameters)}")


def chunks(items: Sequence, size: int) -> Iterator[Sequence]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


def _is_wanted(release: dict) -> bool:
    if release.get("release_group_primary_type") not in RELEASE_KINDS:
        return False
    if release.get("release_group_secondary_type"):
        return False

    needed = (
        "release_group_mbid",
        "release_name",
        "release_date",
        "artist_credit_name",
        "artist_mbids",
        "caa_id",
        "caa_release_mbid",
    )
    return all(release.get(name) for name in needed)
