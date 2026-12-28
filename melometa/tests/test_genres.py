import unittest

from melometa_lists.genres import FEWEST_LISTENERS, GENRE_COUNT, make_genres
from tests.samples import make_song

TABLE = [{"id": f"g{n}", "name": f"Genre {n}", "tag": f"tag {n}"} for n in range(11)]
SONGS = [make_song(number, listeners=100 + number) for number in range(30)]


class GenresTest(unittest.TestCase):
    def test_a_spare_steps_in_for_a_short_genre(self):
        short = {"tag 2"}
        genres = self._make(lambda tag: self._ids(3 if tag in short else 20))
        self.assertEqual(
            [genre["id"] for genre in genres],
            ["g0", "g1", "g3", "g4", "g5", "g6", "g7", "g8"],
        )

    def test_does_not_ask_for_spares_it_does_not_need(self):
        asked = []
        self._make(lambda tag: asked.append(tag) or self._ids(20))
        self.assertEqual(len(asked), GENRE_COUNT)

    def test_puts_the_best_known_songs_first(self):
        songs = self._make(lambda tag: self._ids(20))[0]["songs"]
        self.assertEqual(songs[0]["title"], "Song 19")

    def test_leaves_out_songs_with_few_listeners(self):
        unknown = [make_song(n, listeners=FEWEST_LISTENERS - 1) for n in range(30)]
        self.assertEqual(make_genres(TABLE, unknown, lambda tag: self._ids(30)), [])

    def _make(self, find_tagged) -> list[dict]:
        return make_genres(TABLE, SONGS, find_tagged)

    def _ids(self, count: int) -> list[str]:
        return [song.id for song in SONGS[:count]]
