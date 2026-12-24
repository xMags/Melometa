import unittest

from melometa_lists.song_list import SongListError, count_songs, make_song_list, pack, unpack
from tests.samples import make_song


class SongListTest(unittest.TestCase):
    def test_packing_gives_the_same_text_back(self):
        text = "melometa-songs\t1\t0\t0\t0\nDéjà 夜\n"
        self.assertEqual(unpack(pack(text)), text)

    def test_refuses_a_damaged_list(self):
        packed = bytearray(pack("text"))
        packed[-1] ^= 1
        with self.assertRaises(SongListError):
            unpack(bytes(packed))

    def test_songs_name_their_credit_and_album(self):
        album = {"album": "Same", "cover": "7", "cover_release_id": make_song(9).id}
        artist = {"artist": "Artist", "artist_id": make_song(8).id}
        songs = [
            make_song(1, listeners=30, **album, **artist),
            make_song(2, listeners=20, **album, **artist),
            make_song(3, listeners=10, album="", artist_count=2),
        ]
        header, *lines = unpack(make_song_list(songs)).splitlines()
        self.assertEqual(header, "melometa-songs\t1\t2\t1\t3")
        self.assertEqual(lines[0].split("\t")[1:], ["Artist", "1"])
        self.assertEqual(lines[1].split("\t")[2], "0")
        self.assertEqual(lines[2].split("\t")[1:], ["7", "Same"])

        self.assertEqual(lines[3], "AAAAAQAAQACAAAAAAAAAAA\t0\t0\t30\tSong 1")
        self.assertEqual(lines[4].split("\t")[1:], ["0", "0", "20", "Song 2"])
        self.assertEqual(lines[5].split("\t")[1:], ["1", "-1", "10", "Song 3"])

    def test_recordings_of_one_song_share_their_listeners(self):
        songs = [
            make_song(1, title="Creep", artist="Band", listeners=5),
            make_song(2, title="Creep (Live)", artist="BAND", listeners=9),
            make_song(3, listeners=10),
        ]
        packed = make_song_list(songs)
        self.assertEqual(count_songs(packed), 2)
        self.assertIn("\t14\tCreep (Live)\n", unpack(packed))

    def test_keeps_only_the_best_songs(self):
        songs = [make_song(number, listeners=number) for number in range(1, 9)]
        self.assertEqual(count_songs(make_song_list(songs, limit=3)), 3)
