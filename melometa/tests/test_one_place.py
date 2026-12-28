import unittest

from melometa_lists.one_place import few_songs_per_artist, one_artist_per_family, one_place_each

GROUPS = {"singer": {"band"}, "drummer": {"band"}}


def song(number: int, artist_id: str, title: str | None = None) -> dict:
    return {"id": str(number), "title": title or f"Song {number}", "artistId": artist_id}


class OnePlaceEachTest(unittest.TestCase):
    def test_a_group_and_its_members_share_one_place(self):
        self.assertEqual(self._keep("band", "singer", "other"), ["band", "other"])
        self.assertEqual(self._keep("singer", "band", "other"), ["singer", "other"])

    def test_fellow_members_share_one_place(self):
        self.assertEqual(self._keep("singer", "drummer"), ["singer"])

    def test_strangers_keep_their_places(self):
        self.assertEqual(self._keep("one", "two", "band"), ["one", "two", "band"])

    def _keep(self, *artists: str) -> list[str]:
        return one_place_each(artists, lambda artist: artist, GROUPS)


class OneArtistPerFamilyTest(unittest.TestCase):
    def test_an_artist_with_a_place_keeps_all_songs(self):
        songs = [song(1, "singer"), song(2, "band"), song(3, "singer"), song(4, "drummer")]
        kept = one_artist_per_family(songs, GROUPS)
        self.assertEqual([entry["id"] for entry in kept], ["1", "3"])

    def test_songs_without_a_known_artist_stay(self):
        songs = [{"id": "1", "title": "A"}, {"id": "2", "title": "B"}]
        self.assertEqual(one_artist_per_family(songs, GROUPS), songs)


class FewSongsPerArtistTest(unittest.TestCase):
    def test_stops_at_the_limits(self):
        songs = [song(1, "a"), song(2, "a"), song(3, "a"), song(4, "b"), song(5, "c")]
        kept = few_songs_per_artist(songs, each=2, limit=3)
        self.assertEqual([entry["id"] for entry in kept], ["1", "2", "4"])

    def test_leaves_out_another_recording_of_a_song(self):
        songs = [song(1, "a", "Creep"), song(2, "a", "Creep (Live)"), song(3, "a", "Lucky")]
        kept = few_songs_per_artist(songs, each=2, limit=9)
        self.assertEqual([entry["id"] for entry in kept], ["1", "3"])
