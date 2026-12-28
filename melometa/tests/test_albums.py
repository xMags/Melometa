import unittest

from melometa_lists.albums import make_albums, make_decades, original_years
from tests.samples import make_id, make_song


class FakeListenBrainz:
    """Knows that song 1 is on an album from 1971; nothing is known about other songs."""

    def albums_of_songs(self, song_ids):
        return {make_id(1): "album", make_id(2): "undated album"}

    def first_years(self, album_ids):
        return {"album": 1971}


class DecadesTest(unittest.TestCase):
    def test_uses_the_year_the_album_first_came_out(self):
        songs = [make_song(number).entry() for number in range(1, 4)]
        years = original_years(FakeListenBrainz(), songs)
        self.assertEqual(years, {make_id(1): 1971})

        seventies = make_decades(songs, years, {})[0]
        self.assertEqual((seventies["id"], seventies["name"]), ("1970s", "70s"))
        self.assertEqual(seventies["songs"], songs[:1])

    def test_a_decade_ends_with_its_ninth_year(self):
        songs = [make_song(1).entry(), make_song(2).entry()]
        decades = make_decades(songs, {make_id(1): 1979, make_id(2): 1980}, {})
        self.assertEqual([len(decade["songs"]) for decade in decades], [1, 1, 0, 0])


class AlbumsTest(unittest.TestCase):
    def test_one_album_per_artist_without_the_artist_id(self):
        albums = [{"id": "1", "artistId": "a"}, {"id": "2", "artistId": "a"}]
        self.assertEqual(make_albums(albums, {}), [{"id": "1"}])
