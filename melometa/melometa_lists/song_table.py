"""The counted songs: one line per recording, with its number of listeners."""

import lzma
import re
import unicodedata
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path

BRACKETS = re.compile(r"[\(\[].*?[\)\]]")


@dataclass(frozen=True, slots=True)
class CountedSong:
    id: str
    listeners: int
    title: str
    artist: str
    album: str
    cover: str
    cover_release_id: str
    release_id: str
    artist_id: str
    artist_count: int
    area: str = ""

    def entry(self) -> dict[str, str]:
        """The song as the lists hold it, without what is not known."""
        values = {
            "id": self.id,
            "title": self.title,
            "artistId": self.artist_id,
            "artist": self.artist,
            "releaseId": self.release_id,
            "album": self.album,
            "coverRelease": self.cover_release_id,
            "cover": self.cover,
        }
        return {name: value for name, value in values.items() if value}


def read_songs(path: Path) -> Iterator[CountedSong]:
    """Leaves out songs without a title or an artist name."""
    open_table = lzma.open if path.suffix == ".xz" else open
    with open_table(path, "rt", encoding="utf-8", newline="\n") as lines:
        for line in lines:
            song = _parse_song(line.rstrip("\n").split("\t"))
            if song.title and song.artist:
                yield song


def format_songs(songs: Iterable[CountedSong]) -> str:
    return "".join(_format_song(song) for song in songs)


def comparable(text: str) -> str:
    """The text without case, accents, apostrophes and punctuation."""
    plain = unicodedata.normalize("NFKD", re.sub("['’]", "", text.casefold()))
    letters = "".join(letter for letter in plain if not unicodedata.combining(letter))
    return re.sub(r"[\W_]+", " ", letters).strip()


def comparable_title(title: str) -> str:
    """Also ignores additions such as "(Remastered)", unless the title is nothing else."""
    return comparable(BRACKETS.sub("", title)) or comparable(title)


def _parse_song(fields: list[str]) -> CountedSong:
    recording, listeners, title, artist, album, cover, *ids, artist_count = fields[:10]
    # The export has a few ids in capitals; the services answer in small letters.
    cover_release_id, release_id, artist_id = (some_id.lower() for some_id in ids)
    return CountedSong(
        id=_dashed(recording),
        listeners=int(listeners),
        title=title,
        artist=artist,
        album=album,
        cover=cover,
        cover_release_id=cover_release_id,
        release_id=release_id,
        artist_id=artist_id,
        artist_count=int(artist_count),
        area=fields[10] if len(fields) > 10 else "",
    )


def _format_song(song: CountedSong) -> str:
    fields = [
        song.id.replace("-", ""),
        str(song.listeners),
        song.title,
        song.artist,
        song.album,
        song.cover,
        song.cover_release_id,
        song.release_id,
        song.artist_id,
        str(song.artist_count),
        song.area,
    ]
    return "\t".join(fields) + "\n"


def _dashed(text: str) -> str:
    return f"{text[:8]}-{text[8:12]}-{text[12:16]}-{text[16:20]}-{text[20:]}"
