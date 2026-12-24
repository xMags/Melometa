import tempfile
import unittest
from pathlib import Path

from melometa_lists.song_table import comparable, comparable_title, format_songs, read_songs
from tests.samples import make_song


class ComparableTitleTest(unittest.TestCase):
    def test_ignores_case_accents_and_punctuation(self):
        self.assertEqual(comparable("Déjà-Vu!"), comparable("DEJA VU"))

    def test_ignores_both_apostrophes(self):
        self.assertEqual(comparable("Don't Stop"), comparable("Don’t stop"))
        self.assertEqual(comparable("Don't"), "dont")

    def test_ignores_additions_in_brackets(self):
        self.assertEqual(comparable_title("Creep (Remastered) [Live]"), "creep")

    def test_keeps_a_title_that_is_only_brackets(self):
        self.assertEqual(comparable_title("(Untitled)"), "untitled")

    def test_keeps_other_scripts(self):
        self.assertEqual(comparable_title("夜に駆ける"), comparable("夜に駆ける"))
        self.assertNotEqual(comparable("夜に駆ける"), "")


class SongTableTest(unittest.TestCase):
    def test_reads_what_was_written(self):
        songs = [make_song(1, area="France"), make_song(2, artist_count=3, album="")]
        self.assertEqual(self._read(format_songs(songs)), songs)

    def test_leaves_out_songs_without_a_title_or_artist(self):
        songs = [make_song(1, title=""), make_song(2, artist=""), make_song(3)]
        self.assertEqual(self._read(format_songs(songs)), songs[2:])

    def test_turns_capital_ids_into_small_letters(self):
        song = make_song(1, artist_id="F126D39A-7fb7-43aa-ba17-23c9e065594c")
        (read,) = self._read(format_songs([song]))
        self.assertEqual(read.artist_id, "f126d39a-7fb7-43aa-ba17-23c9e065594c")

    def _read(self, text: str) -> list:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "songs.tsv"
            path.write_text(text, encoding="utf-8", newline="\n")
            return list(read_songs(path))
