"""The songs of each genre, by listeners."""

from collections.abc import Callable, Iterable, Mapping, Sequence

from melometa_lists.one_place import few_songs_per_artist
from melometa_lists.song_table import CountedSong

# The player shows genres in rows of four (two when narrow), so the count is fixed. The last
# entries of the table step in for a genre that is too short.
GENRE_COUNT = 8
FEWEST_SONGS = 10
LONGEST_LIST = 50
SONGS_PER_ARTIST = 2

# Songs with fewer listeners are too unknown for a list.
FEWEST_LISTENERS = 25


def make_genres(
    table: Iterable[Mapping[str, str]],
    songs: Sequence[CountedSong],
    find_tagged: Callable[[str], list[str]],
) -> list[dict]:
    """May hold fewer than GENRE_COUNT genres when too many are short."""
    known = {song.id: song for song in songs if song.listeners >= FEWEST_LISTENERS}
    genres = []
    for genre in table:
        found = _best_songs(find_tagged(genre["tag"]), known)
        if len(found) >= FEWEST_SONGS:
            genres.append({"id": genre["id"], "name": genre["name"], "songs": found})
        if len(genres) == GENRE_COUNT:
            break
    return genres


def _best_songs(song_ids: Iterable[str], known: Mapping[str, CountedSong]) -> list[dict]:
    found = [known[song_id] for song_id in song_ids if song_id in known]
    found.sort(key=lambda song: -song.listeners)
    entries = [song.entry() for song in found]
    return few_songs_per_artist(entries, each=SONGS_PER_ARTIST, limit=LONGEST_LIST)
