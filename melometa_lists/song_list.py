"""The song list the player searches: the most listened-to songs, packed small.

The file is the SHA-256 of all that follows (32 bytes), the length of the text (4 bytes, big end
first) and the text compressed with zlib. The text has one line per item, its fields separated by
tabs: a first line with the counts, then artist credits, albums and songs. Songs name their credit
and album by line number; ids are written as 22 letters of URL-safe Base64.
"""

import base64
import hashlib
import struct
import zlib
from collections.abc import Iterable

from melometa_lists.song_table import CountedSong, comparable, comparable_title

FORMAT = 1
NAME = "melometa-songs"
SONGS = 200_000
COMPARED_RECORDINGS = 900_000
NO_ALBUM = -1

DIGEST_BYTES = hashlib.sha256().digest_size
LENGTH = struct.Struct(">I")


class SongListError(Exception):
    """The song list is damaged."""


def make_song_list(songs: Iterable[CountedSong], limit: int = SONGS) -> bytes:
    return pack(_format_list(_best_songs(songs, limit)))


def pack(text: str) -> bytes:
    content = text.encode()
    packed = LENGTH.pack(len(content)) + zlib.compress(content, 9)
    return hashlib.sha256(packed).digest() + packed


def unpack(song_list: bytes) -> str:
    digest, packed = song_list[:DIGEST_BYTES], song_list[DIGEST_BYTES:]
    if hashlib.sha256(packed).digest() != digest:
        raise SongListError("the song list does not match its checksum")

    (length,) = LENGTH.unpack_from(packed)
    content = zlib.decompress(packed[LENGTH.size :])
    if len(content) != length:
        raise SongListError("the song list does not have the length it states")
    return content.decode()


def count_songs(song_list: bytes) -> int:
    name, version, _, _, songs = unpack(song_list).split("\n", 1)[0].split("\t")
    if (name, version) != (NAME, str(FORMAT)):
        raise SongListError("the song list has an unknown format")
    return int(songs)


def _best_songs(songs: Iterable[CountedSong], limit: int) -> list[tuple[int, CountedSong]]:
    """One entry per song: other recordings of the same title and artist add their listeners."""
    ordered = sorted(songs, key=lambda song: -song.listeners)
    listeners, best_recording = {}, {}
    for song in ordered[:COMPARED_RECORDINGS]:
        key = (comparable_title(song.title), comparable(song.artist))
        if not key[0]:
            continue
        listeners[key] = listeners.get(key, 0) + song.listeners
        best_recording.setdefault(key, song)

    best = sorted(listeners, key=lambda key: -listeners[key])[:limit]
    return [(listeners[key], best_recording[key]) for key in best]


def _format_list(songs: Iterable[tuple[int, CountedSong]]) -> str:
    credits, albums, song_lines = {}, {}, []
    for listeners, song in songs:
        credit_line = credits.setdefault(_credit(song), len(credits))
        album_line = albums.setdefault(_album(song), len(albums)) if song.album else NO_ALBUM
        fields = (_short_id(song.id), credit_line, album_line, listeners, song.title)
        song_lines.append(_line(fields))

    counts = (NAME, FORMAT, len(credits), len(albums), len(song_lines))
    lines = [_line(counts), *map(_line, credits), *map(_line, albums), *song_lines]
    return "\n".join(lines) + "\n"


def _credit(song: CountedSong) -> tuple:
    is_one_artist = song.artist_count == 1
    return _short_id(song.artist_id), song.artist, int(is_one_artist)


def _album(song: CountedSong) -> tuple:
    release_id = song.cover_release_id if song.cover else song.release_id
    return _short_id(release_id), song.cover, song.album


def _line(fields: Iterable) -> str:
    return "\t".join(map(str, fields))


def _short_id(text: str) -> str:
    content = bytes.fromhex(text.replace("-", ""))
    return base64.urlsafe_b64encode(content).rstrip(b"=").decode()
