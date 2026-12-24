"""The folder that is put online: the lists, the song list and the index naming them all."""

import hashlib
import json
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

FORMAT = 1
INDEX_NAME = "index.json"
HEADERS_NAME = "_headers"
HASH_LENGTH = 12

# What the host allows.
MOST_FILES = 20_000
MOST_BYTES = 25_000_000

FILE_PATH = re.compile(r"(daily|songs|countries/[a-z]{2})-[0-9a-f]{12}\.(json|bin)")

# Every name except the index holds a hash of its content, so those files never change.
HEADERS = """\
/*
  X-Content-Type-Options: nosniff

/index.json
  Cache-Control: public, max-age=300
  Content-Type: application/json

/daily-*
  Cache-Control: public, max-age=31536000, immutable
  Content-Type: application/json

/countries/*
  Cache-Control: public, max-age=31536000, immutable
  Content-Type: application/json

/songs-*
  Cache-Control: public, max-age=31536000, immutable
  Content-Type: application/octet-stream
"""


class SiteError(Exception):
    """The folder or its index is not as it should be."""


@dataclass(frozen=True)
class Site:
    index: dict
    files: dict[str, bytes]


def make_site(daily: Mapping, countries: Mapping[str, Mapping], song_list: bytes) -> Site:
    files = {}
    index = {
        "format": FORMAT,
        "made": daily["made"],
        "daily": _add_file(files, "daily", ".json", to_json(daily)),
        "songs": _add_file(files, "songs", ".bin", song_list),
        "countries": {
            code: _add_file(files, f"countries/{code}", ".json", to_json(lists))
            for code, lists in sorted(countries.items())
        },
    }
    return Site(index, files)


def write_site(folder: Path, site: Site) -> None:
    """Adds the new files, then switches the index to them.

    Files of the replaced index stay for one more round: a player may still hold that index.
    """
    previous = read_index(folder)
    for path, content in site.files.items():
        replace_file(folder / path, content)
    check_files(folder, site.index)

    replace_file(folder / HEADERS_NAME, HEADERS.encode())
    replace_file(folder / INDEX_NAME, to_json(site.index))
    _remove_other_files(folder, paths_in(site.index) | paths_in(previous))
    _check_file_count(folder)


def read_index(folder: Path) -> dict | None:
    path = folder / INDEX_NAME
    if not path.exists():
        return None
    return parse_index(path.read_bytes())


def parse_index(content: bytes) -> dict:
    """Refuses an index that names files outside the folder."""
    try:
        index = json.loads(content)
        is_known = index["format"] == FORMAT and all(map(FILE_PATH.fullmatch, paths_in(index)))
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise SiteError("the index cannot be read") from error

    if not is_known:
        raise SiteError("the index has an unknown format")
    return index


def index_entries(index: Mapping | None) -> list[Mapping]:
    if index is None:
        return []
    return [index["daily"], index["songs"], *index["countries"].values()]


def paths_in(index: Mapping | None) -> set[str]:
    return {entry["path"] for entry in index_entries(index)}


def check_files(folder: Path, index: Mapping) -> None:
    """Compares every file with what the index says about it."""
    for entry in index_entries(index):
        path = folder / entry["path"]
        if not path.is_file():
            raise SiteError(f"{entry['path']} is missing")
        if not matches_entry(path.read_bytes(), entry):
            raise SiteError(f"{entry['path']} differs from the index")


def matches_entry(content: bytes, entry: Mapping) -> bool:
    if len(content) != entry["bytes"]:
        return False
    return hashlib.sha256(content).hexdigest() == entry["sha256"]


def replace_file(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_bytes(content)
    os.replace(part, path)


def to_json(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def _add_file(files: dict[str, bytes], name: str, suffix: str, content: bytes) -> dict:
    if len(content) > MOST_BYTES:
        raise SiteError(f"{name} has {len(content)} bytes, more than the host takes")

    digest = hashlib.sha256(content).hexdigest()
    path = f"{name}-{digest[:HASH_LENGTH]}{suffix}"
    files[path] = content
    return {"path": path, "sha256": digest, "bytes": len(content)}


def _remove_other_files(folder: Path, named: set[str]) -> None:
    kept = named | {INDEX_NAME, HEADERS_NAME}
    for path in folder.rglob("*"):
        if path.is_file() and path.relative_to(folder).as_posix() not in kept:
            path.unlink()


def _check_file_count(folder: Path) -> None:
    count = sum(path.is_file() for path in folder.rglob("*"))
    if count > MOST_FILES:
        raise SiteError(f"{count} files, more than the host takes")
