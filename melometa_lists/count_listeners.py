"""Counts how many people listened to each song, from the ListenBrainz statistics export."""

import json
import sys
import tarfile
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import BinaryIO

from melometa_lists.song_table import CountedSong

STATISTICS_NAME = "recordings_all_time.jsonl"

# Rarer songs are left out. The details are kept only once a song reaches this number, because
# the export names far more songs than fit in memory with their titles.
FEWEST_LISTENERS = 10
PROGRESS_LISTENERS = 5000


class ExportError(Exception):
    """The export does not hold the statistics."""


def count_export(path: Path) -> list[CountedSong]:
    """Reads a .tar.zst export (needs Python 3.14), a .tar, or a .tar from standard input."""
    if str(path) == "-":
        return _count_archive(sys.stdin.buffer, "r|")

    mode = "r|zst" if path.suffix == ".zst" else "r|"
    with path.open("rb") as export:
        return _count_archive(export, mode)


def count_listeners(lines: Iterable[bytes]) -> list[CountedSong]:
    """Takes one line of JSON for each listener, holding the songs that person played."""
    counts: dict[bytes, int] = {}
    details: dict[bytes, dict] = {}
    for number, line in enumerate(lines, 1):
        for song_id, recording in _songs_of_listener(line).items():
            counts[song_id] = counts.get(song_id, 0) + 1
            if counts[song_id] == FEWEST_LISTENERS:
                details[song_id] = recording
        if number % PROGRESS_LISTENERS == 0:
            print(f"{number} listeners, {len(counts)} songs", flush=True)

    return [_counted_song(recording, counts[song_id]) for song_id, recording in details.items()]


def _count_archive(export: BinaryIO, mode: str) -> list[CountedSong]:
    try:
        with tarfile.open(fileobj=export, mode=mode) as archive:
            for member in archive:
                if member.name.endswith(STATISTICS_NAME):
                    return count_listeners(archive.extractfile(member))
    except tarfile.CompressionError as error:
        raise ExportError("reading .zst needs Python 3.14; see docs/RUNNING.md") from error
    raise ExportError(f"the export holds no {STATISTICS_NAME}")


def _songs_of_listener(line: bytes) -> dict[bytes, dict]:
    """Each song once, by its id as bytes, which take far less memory than text."""
    try:
        recordings = json.loads(line).get("data") or []
    except ValueError:
        return {}

    songs = {}
    for recording in recordings:
        if song_id := recording.get("recording_mbid"):
            songs.setdefault(bytes.fromhex(song_id.replace("-", "")), recording)
    return songs


def _counted_song(recording: dict, listeners: int) -> CountedSong:
    artist_ids = recording.get("artist_mbids") or []
    return CountedSong(
        id=recording["recording_mbid"],
        listeners=listeners,
        title=_one_line(recording.get("track_name")),
        artist=_one_line(recording.get("artist_name")),
        album=_one_line(recording.get("release_name")),
        cover=str(recording.get("caa_id") or ""),
        cover_release_id=recording.get("caa_release_mbid") or "",
        release_id=recording.get("release_mbid") or "",
        artist_id=artist_ids[0] if artist_ids else "",
        artist_count=len(artist_ids),
    )


def _one_line(text: str | None) -> str:
    return (text or "").translate(str.maketrans("\t\n\r", "   "))
