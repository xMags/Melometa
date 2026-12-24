import unittest

from melometa_lists.new_releases import rank_releases
from tests.samples import make_release


class NewReleasesTest(unittest.TestCase):
    def test_an_album_counts_more_than_a_single(self):
        releases = [make_release(1, "a", "Single"), make_release(2, "b", "Album")]
        ranked = rank_releases(releases, {"a": 150, "b": 100})
        self.assertEqual([release["kind"] for release in ranked], ["album", "single"])

    def test_one_release_per_artist_and_none_of_unknown_artists(self):
        releases = [make_release(1, "a"), make_release(2, "a"), make_release(3, "unknown")]
        self.assertEqual(len(rank_releases(releases, {"a": 100})), 1)
