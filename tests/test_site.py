import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from melometa_lists.site import SiteError, check_files, make_site, parse_index, write_site

DAILY = {"made": "2027-01-02", "name": "Été"}


class SiteTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def test_the_index_describes_every_file(self):
        self._write(b"songs")
        index = json.loads((self.folder / "index.json").read_bytes())
        self.assertEqual((index["format"], index["made"]), (1, "2027-01-02"))

        entry = index["countries"]["fr"]
        content = (self.folder / entry["path"]).read_bytes()
        digest = hashlib.sha256(content).hexdigest()
        self.assertEqual(entry["path"], f"countries/fr-{digest[:12]}.json")
        self.assertEqual((entry["sha256"], entry["bytes"]), (digest, len(content)))
        check_files(self.folder, index)

    def test_files_of_the_last_index_stay_for_one_round(self):
        self._write(b"first")
        self._write(b"second")
        self.assertEqual(self._song_lists(), {b"first", b"second"})

        self._write(b"third")
        self.assertEqual(self._song_lists(), {b"second", b"third"})

    def test_finds_a_changed_file(self):
        index = self._write(b"songs")
        (self.folder / index["songs"]["path"]).write_bytes(b"other")
        with self.assertRaises(SiteError):
            check_files(self.folder, index)

    def test_refuses_an_index_that_leaves_the_folder(self):
        index = make_site(DAILY, {}, b"songs").index
        index["songs"]["path"] = "../songs-0123456789ab.bin"
        with self.assertRaises(SiteError):
            parse_index(json.dumps(index).encode())

    def test_refuses_a_file_the_host_does_not_take(self):
        with self.assertRaises(SiteError):
            make_site(DAILY, {}, bytes(25_000_001))

    def _write(self, song_list: bytes) -> dict:
        site = make_site(DAILY, {"fr": {"format": 1}}, song_list)
        write_site(self.folder, site)
        return site.index

    def _song_lists(self) -> set[bytes]:
        return {path.read_bytes() for path in self.folder.glob("songs-*.bin")}
