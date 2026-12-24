import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path

from melometa_lists.count_listeners import ExportError, count_export
from melometa_lists.daily_songs import pick_daily_songs
from tests.samples import make_id, make_song

RECORDING = {
    "recording_mbid": make_id(1),
    "track_name": "A\tsong",
    "artist_name": "Artist",
    "release_name": None,
    "artist_mbids": [make_id(2), make_id(3)],
}
RARE_RECORDING = RECORDING | {"recording_mbid": make_id(4)}


class CountExportTest(unittest.TestCase):
    def test_counts_each_listener_once_and_leaves_out_rare_songs(self):
        listener = json.dumps({"data": [RECORDING, RECORDING]})
        rare = json.dumps({"data": [RARE_RECORDING]})
        lines = [listener] * 12 + [rare] * 9 + ["not json"]
        (song,) = self._count("dump/recordings_all_time.jsonl", lines)

        self.assertEqual((song.id, song.listeners), (make_id(1), 12))
        self.assertEqual((song.title, song.album, song.artist_count), ("A song", "", 2))

    def test_refuses_an_export_without_the_statistics(self):
        with self.assertRaises(ExportError):
            self._count("dump/other.jsonl", [])

    def _count(self, name: str, lines: list[str]) -> list:
        content = "\n".join(lines).encode()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "export.tar"
            with tarfile.open(path, "w") as archive:
                member = tarfile.TarInfo(name)
                member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
            return count_export(path)


class PickDailySongsTest(unittest.TestCase):
    def test_keeps_what_the_daily_run_reads(self):
        artist = make_id(77)
        popular = make_song(1, listeners=25)
        rare = make_song(2, listeners=24)
        of_placed_artist = [
            make_song(number, artist_id=artist, listeners=24, artist_count=2)
            for number in range(10, 21)
        ]
        names_the_artist = make_song(30, artist_id=artist, listeners=11)

        picked = pick_daily_songs(
            [popular, rare, *of_placed_artist, names_the_artist],
            {artist: "Lyon", rare.artist_id: "Nowhere", popular.artist_id: None},
            {"Lyon": "fr"},
        )
        expected = [popular.id, *(song.id for song in of_placed_artist[:10]), names_the_artist.id]
        self.assertEqual([song.id for song in picked], expected)
        self.assertEqual([song.area for song in picked], [""] + ["Lyon"] * 11)
