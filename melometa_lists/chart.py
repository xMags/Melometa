"""This month's most played songs and artists in the whole world."""

from collections.abc import Iterable

from melometa_lists.one_place import few_songs_per_artist

LONGEST_LIST = 50


def chart_songs(recordings: Iterable[dict]) -> list[dict]:
    songs = [_entry(recording) for recording in recordings if recording.get("recording_mbid")]
    return few_songs_per_artist(songs, each=1, limit=LONGEST_LIST)


def chart_artists(artists: Iterable[dict]) -> list[dict]:
    return [
        {"id": artist["artist_mbid"], "name": artist["artist_name"]}
        for artist in artists
        if artist.get("artist_mbid")
    ]


def _entry(recording: dict) -> dict[str, str]:
    values = {
        "id": recording["recording_mbid"],
        "title": recording["track_name"],
        "artist": recording["artist_name"],
        "artistId": (recording.get("artist_mbids") or [""])[0],
        "releaseId": recording.get("release_mbid"),
        "album": recording.get("release_name"),
        "coverRelease": recording.get("caa_release_mbid"),
        "cover": str(recording.get("caa_id") or ""),
    }
    return {name: value for name, value in values.items() if value}
