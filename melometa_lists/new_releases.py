"""New albums, EPs and singles, by how many listeners their artists have."""

from collections.abc import Iterable, Mapping

from melometa_lists.one_place import few_per_artist

LONGEST_LIST = 60
KIND_WEIGHTS = {"Album": 1.0, "EP": 0.7, "Single": 0.5}


def rank_releases(
    releases: Iterable[dict], fame: Mapping[str, int], limit: int = LONGEST_LIST
) -> list[dict]:
    """One release per artist; artists without known listeners are left out."""
    known = [release for release in releases if fame.get(_first_artist(release))]
    known.sort(key=lambda release: -_weight(release, fame))
    entries = [(_first_artist(release), _entry(release)) for release in known]
    return few_per_artist(entries, each=1, limit=limit)


def _first_artist(release: dict) -> str:
    return release["artist_mbids"][0]


def _weight(release: dict, fame: Mapping[str, int]) -> float:
    return fame[_first_artist(release)] * KIND_WEIGHTS[release["release_group_primary_type"]]


def _entry(release: dict) -> dict[str, str]:
    return {
        "id": release["release_group_mbid"],
        "title": release["release_name"],
        "artist": release["artist_credit_name"],
        "date": release["release_date"],
        "kind": release["release_group_primary_type"].lower(),
        "coverRelease": release["caa_release_mbid"],
        "cover": str(release["caa_id"]),
    }
