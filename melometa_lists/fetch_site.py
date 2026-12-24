"""Downloads the folder that is online now, for the daily run to compare with and carry on from.

    python -m melometa_lists.fetch_site https://lists.example.com
"""

import argparse
import sys
from pathlib import Path

from melometa_lists.http_client import HttpClient, ServiceError, user_agent
from melometa_lists.site import (
    INDEX_NAME,
    SiteError,
    index_entries,
    matches_entry,
    parse_index,
    replace_file,
)


def main() -> None:
    options = _read_options()
    client = HttpClient(user_agent(), pause_seconds=0)
    try:
        fetch_site(client, options.address.rstrip("/"), options.out)
    except (ServiceError, SiteError) as problem:
        sys.exit(f"Stopped, what is online cannot be read: {problem}")


def fetch_site(client: HttpClient, address: str, folder: Path) -> None:
    content = client.get_bytes(f"{address}/{INDEX_NAME}")
    entries = index_entries(parse_index(content))
    for entry in entries:
        _fetch_file(client, address, entry, folder)

    # Written last: an index in the folder means that its files were tried.
    replace_file(folder / INDEX_NAME, content)
    print(f"{len(entries)} files fetched from {address}")


def _fetch_file(client: HttpClient, address: str, entry: dict, folder: Path) -> None:
    """A missing file must not stop the run that would repair it."""
    try:
        content = client.get_bytes(f"{address}/{entry['path']}")
    except ServiceError as problem:
        print(f"left out: {problem}")
        return

    if not matches_entry(content, entry):
        print(f"left out: {entry['path']} differs from the index")
        return
    replace_file(folder / entry["path"], content)


def _read_options() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download the folder that is online now.")
    parser.add_argument("address", help="where the folder is online")
    parser.add_argument("--out", type=Path, default=Path("public"), help="folder to write")
    return parser.parse_args()


if __name__ == "__main__":
    main()
