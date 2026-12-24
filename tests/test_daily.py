"""Bad lists must leave the folder as it was."""

import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest import mock

from melometa_lists import checks
from melometa_lists.checks import CheckError
from melometa_lists.daily import publish
from melometa_lists.song_list import make_song_list
from tests.samples import make_good_lists, make_song

SONG_LIST = make_song_list([make_song(number) for number in range(5)])


@mock.patch.object(checks, "FEWEST_LISTED_SONGS", 5)
class KeepOldListsTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def test_good_lists_replace_the_old_ones(self):
        self._publish(make_good_lists())
        before = self._content()
        self._publish(make_good_lists(country_count=51))
        self.assertNotEqual(self._content(), before)

    def test_short_lists_are_refused(self):
        lists = make_good_lists()
        self._assert_refused(self._with_daily(lists, topSongs=lists.daily["topSongs"][:5]))

    def test_a_missing_genre_is_refused(self):
        lists = make_good_lists()
        self._assert_refused(self._with_daily(lists, genres=lists.daily["genres"][:7]))

    def test_a_wrong_id_is_refused(self):
        lists = make_good_lists()
        albums = [*lists.daily["albums"], {"id": "../x", "title": "A", "artist": "B"}]
        self._assert_refused(self._with_daily(lists, albums=albums))

    def test_a_damaged_song_list_is_refused(self):
        self._assert_refused(make_good_lists(), song_list=b"damaged" * 10)

    def test_losing_many_countries_is_refused_unless_accepted(self):
        fewer = make_good_lists(country_count=44)
        self._assert_refused(fewer)
        self._publish(fewer, accept_drop=True)

    def test_losing_a_few_countries_is_fine(self):
        self._publish(make_good_lists(country_count=50))
        self._publish(make_good_lists(country_count=46))

    def _assert_refused(self, lists, song_list: bytes = SONG_LIST) -> None:
        self._publish(make_good_lists())
        before = self._content()
        with self.assertRaises(CheckError):
            publish(lists, song_list, self.folder, accept_drop=False)
        self.assertEqual(self._content(), before)

    def _publish(self, lists, accept_drop: bool = False) -> None:
        publish(lists, SONG_LIST, self.folder, accept_drop)

    def _content(self) -> dict[Path, bytes]:
        return {path: path.read_bytes() for path in self.folder.rglob("*") if path.is_file()}

    def _with_daily(self, lists, **changes):
        return replace(lists, daily=lists.daily | changes)
