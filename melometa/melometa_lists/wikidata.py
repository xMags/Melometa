"""Asks Wikidata which groups an artist is or was a member of."""

from collections import defaultdict
from collections.abc import Collection
from urllib.parse import urlencode

from melometa_lists.http_client import HttpClient
from melometa_lists.listenbrainz import chunks

# Version 2 of the query service. Version 1, at query.wikidata.org, ends in June 2027.
ADDRESS = "https://query-next.wikidata.org/sparql"
RESULT_TYPE = "application/sparql-results+json"
ARTISTS_PER_REQUEST = 500

# P434 is the MusicBrainz artist id, P463 is "member of".
QUERY = """
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
SELECT ?artistId ?groupId WHERE {{
  VALUES ?artistId {{ {artist_ids} }}
  ?artist wdt:P434 ?artistId ; wdt:P463 ?group .
  ?group wdt:P434 ?groupId .
}}
"""


def groups_of_artists(client: HttpClient, artist_ids: Collection[str]) -> dict[str, set[str]]:
    """The groups of each artist who has any, all by MusicBrainz id."""
    groups = defaultdict(set)
    for part in chunks(sorted(artist_ids), ARTISTS_PER_REQUEST):
        query = QUERY.format(artist_ids=" ".join(f'"{artist_id}"' for artist_id in part))
        found = client.post_form(ADDRESS, urlencode({"query": query}).encode(), RESULT_TYPE)
        for row in found["results"]["bindings"]:
            groups[row["artistId"]["value"]].add(row["groupId"]["value"])
    return dict(groups)
