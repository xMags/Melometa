import unittest

from melometa_lists.countries import FEWEST_ARTISTS, make_countries
from melometa_lists.tables import country_of_area
from tests.samples import make_id, make_release, make_song

AREAS = {"Lyon": "fr", "France": "fr", "Austria": "at", "Japan": "jp"}


def songs_from(area: str, artists: int, songs_each: int, start: int = 0) -> list:
    return [
        make_song(
            start + artist * songs_each + number,
            artist_id=make_id(500_000 + start + artist),
            artist=f"Artist {artist}",
            listeners=1000 - artist,
            area=area,
        )
        for artist in range(artists)
        for number in range(songs_each)
    ]


class CountriesTest(unittest.TestCase):
    def test_leaves_out_countries_with_few_artists_or_songs(self):
        few_artists = songs_from("France", FEWEST_ARTISTS - 1, 5)
        few_songs = songs_from("Austria", FEWEST_ARTISTS, 2, start=1000)
        self.assertEqual(make_countries(few_artists + few_songs, AREAS, []), {})

    def test_places_count_for_their_country(self):
        songs = songs_from("France", 10, 5) + songs_from("Lyon", 10, 5, start=1000)
        self.assertEqual(list(make_countries(songs, AREAS, [])), ["fr"])

    def test_featured_countries_come_first(self):
        songs = songs_from("Austria", 20, 5) + songs_from("Japan", 20, 5, start=1000)
        self.assertEqual(list(make_countries(songs, AREAS, [])), ["jp", "at"])

    def test_a_small_country_shows_up_to_three_songs_of_an_artist(self):
        songs = make_countries(songs_from("France", 20, 5), AREAS, [])["fr"]["topSongs"]
        self.assertEqual(len(songs), 50)

        artists = [song["artistId"] for song in songs]
        self.assertEqual(max(map(artists.count, artists)), 3)

    def test_a_shared_song_does_not_name_its_first_artist(self):
        songs = songs_from("France", 20, 5)
        shared = make_song(
            9000,
            artist_id=songs[0].artist_id,
            artist="Artist 0 & Friend",
            artist_count=2,
            listeners=5000,
            area="France",
        )
        artists = make_countries([shared, *songs], AREAS, [])["fr"]["artists"]
        self.assertEqual(artists[0]["name"], "Artist 0")

    def test_shows_new_releases_only_when_there_are_enough(self):
        songs = songs_from("France", 20, 5)
        releases = [make_release(n, songs[n * 5].artist_id) for n in range(5)]
        self.assertEqual(self._release_count(songs, releases), 5)
        self.assertEqual(self._release_count(songs, releases[:4]), 0)

    def _release_count(self, songs: list, releases: list) -> int:
        return len(make_countries(songs, AREAS, releases)["fr"]["newReleases"])


class CountryTableTest(unittest.TestCase):
    def test_knows_names_and_places(self):
        areas = country_of_area()
        self.assertEqual(areas["Türkiye"], areas["Turkey"])
        self.assertEqual(areas["München"], "de")
        self.assertNotIn("Georgia", areas)
