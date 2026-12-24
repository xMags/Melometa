import unittest
from datetime import date
from urllib.parse import parse_qs, urlsplit

from melometa_lists.lists import make_lists
from tests.samples import make_id, make_release, make_song

TODAY = date(2027, 1, 2)
BAND, SINGER = make_id(300_000), make_id(300_001)
SONGS = [make_song(number, listeners=500 - number, area="Lyon") for number in range(60)]


class FakeClient:
    """Answers like the services: song 1's artist sings in the band of song 0."""

    def get_json(self, url: str):
        address = urlsplit(url)
        answers = {
            "/1/stats/sitewide/recordings": {"payload": {"recordings": self._chart(address.query)}},
            "/1/stats/sitewide/artists": {"payload": {"artists": self._artists()}},
            "/1/stats/sitewide/release-groups": {"payload": {"release_groups": []}},
            "/1/explore/fresh-releases/": {"payload": {"releases": self._releases()}},
            "/1/lb-radio/tags": [{"recording_mbid": song.id} for song in SONGS],
        }
        return answers[address.path]

    def post_form(self, url: str, form: bytes, accept: str):
        row = {"artistId": {"value": SINGER}, "groupId": {"value": BAND}}
        return {"results": {"bindings": [row]}}

    def _chart(self, query: str) -> list[dict]:
        if parse_qs(query).get("offset") != ["0"]:
            return []
        return [
            {
                "recording_mbid": song.id,
                "track_name": song.title,
                "artist_name": song.artist,
                "artist_mbids": [song.artist_id],
            }
            for song in SONGS[:3]
        ]

    def _artists(self) -> list[dict]:
        unknown = {"artist_mbid": None, "artist_name": "Unknown"}
        known = [{"artist_mbid": song.artist_id, "artist_name": song.artist} for song in SONGS[:3]]
        return [unknown, *known]

    def _releases(self) -> list[dict]:
        old = make_release(1, SONGS[5].artist_id) | {"release_date": "2026-12-01"}
        return [old, make_release(2, SONGS[6].artist_id)]


class MakeListsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        years = {SONGS[0].id: 1975, SONGS[1].id: 1976, SONGS[2].id: 1977}
        cls.lists = make_lists(FakeClient(), SONGS, years, TODAY)
        cls.daily = cls.lists.daily

    def test_has_every_part_in_a_fixed_order(self):
        parts = "format made newReleases artists topSongs genres countries albums decades"
        self.assertEqual(list(self.daily), parts.split())
        self.assertEqual((self.daily["format"], self.daily["made"]), (1, "2027-01-02"))

    def test_a_member_gives_way_to_the_group_in_every_list(self):
        expected = ["Artist 0", "Artist 2"]
        self.assertEqual([artist["name"] for artist in self.daily["artists"]], expected)
        self.assertEqual([song["artist"] for song in self.daily["topSongs"]], expected)

        seventies = self.daily["decades"][0]["songs"]
        self.assertEqual([song["artist"] for song in seventies], expected)

        french = self.lists.countries["fr"]
        self.assertNotIn(SINGER, [artist["id"] for artist in french["artists"]])
        self.assertNotIn(SINGER, [song["artistId"] for song in french["topSongs"]])

    def test_worldwide_releases_are_three_weeks_old_at_most(self):
        self.assertEqual([r["title"] for r in self.daily["newReleases"]], ["Release 2"])

    def test_countries_name_their_leading_artists(self):
        (country,) = self.daily["countries"]
        self.assertEqual(country["code"], "fr")
        names = [artist["name"] for artist in country["artists"]]
        self.assertEqual(names, ["Artist 0", "Artist 2", "Artist 3"])
