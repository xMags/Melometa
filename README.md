<div align="center">
  <img src="docs/images/logo.svg" alt="" width="112" height="112">

  <h1>Melometa</h1>

  <p>
    <strong>The official addon for <a href="https://github.com/xMags/Last-Music-Player">Last Music Player</a>.</strong><br>
    Search and browse music from around the world, with no account and no API key.
  </p>

  <p>
    <a href="#what-it-does">What it does</a> ·
    <a href="#how-it-works">How it works</a> ·
    <a href="#privacy">Privacy</a> ·
    <a href="#the-lists">The lists</a> ·
    <a href="#licences">Licences</a>
  </p>
</div>

> [!NOTE]
> Melometa is built into version 2.0 of the player, which isn't released yet. There is nothing to install from here.

## What it does

- **Search** for songs, artists and albums, with a page for each artist and album
- **Home** filled with new releases, popular songs and artists, genres and decades
- **Your country's music,** with lists for about 70 countries
- **Lyrics** that follow the song
- **Covers** for songs and albums that lack one

Melometa finds music, but doesn't play it. Songs play from the source you choose in the player.

## How it works

```mermaid
flowchart LR
  data(["ListenBrainz<br>MusicBrainz<br>Wikidata"]) -- "once a day" --> lists["Daily lists<br>(this repository)"]
  lists --> melometa["Melometa<br>in the player"]
  services(["MusicBrainz, ListenBrainz<br>Cover Art Archive<br>Wikipedia, LRCLIB"]) -- "when you search" --> melometa
```

- **The daily lists** fill Home and hold the 200,000 most listened-to songs, so the player can
  show and search them on your PC. It downloads only the files that changed.
- **For everything else,** the player asks the free services directly.

This repository makes the lists. The part inside the app is in the
[player's repository](https://github.com/xMags/Last-Music-Player/tree/main/src/core/melometa).

## Privacy

- **What you look for and play:** the player sends your searches, the songs you play, and the names of
  your songs and albums that lack a cover straight to MusicBrainz, ListenBrainz, LRCLIB and related
  services. Nobody in between sees them.
- **Your country:** to choose the music on Home, the player asks Cloudflare, which hosts the lists,
  which country your connection is in. If you pick a region yourself in Settings, it doesn't ask.

You can switch Melometa off in the player at any time.

## The lists

The lists are plain files that any web host for static files can serve.

| File | What it holds |
| --- | --- |
| `index.json` | The name, SHA-256 and size of every other file |
| `daily-<hash>.json` | The worldwide lists, and the countries with their leading artists |
| `countries/<code>-<hash>.json` | The lists of one country |
| `songs-<hash>.bin` | The song list, in the format described in [`song_list.py`](melometa_lists/song_list.py) |

Read `index.json` first, then only the files whose names changed. `<hash>` is the start of the file's
SHA-256, so a file never changes under the same name and can be cached for a year. Files from the
index before stay for one more round, for players that still hold that index.

To make or host the lists yourself, see [Running your own copy](docs/RUNNING.md).

## Licences

The lists are made from public data of [ListenBrainz](https://listenbrainz.org),
[MusicBrainz](https://musicbrainz.org) and [Wikidata](https://www.wikidata.org). Melometa is not
connected with or approved by any of them.

The code is under the [GNU General Public License v3.0](LICENSE). The data comes with its own terms:

| Data | Used for | Licence |
| - | - | - |
| [ListenBrainz data dumps](https://metabrainz.org/datasets/postgres-dumps#listenbrainz) | Song list, countries, decades | CC0. Commercial use is allowed; financial support is "strongly urged" |
| [MusicBrainz core data](https://musicbrainz.org/doc/About/Data_License) | Names, ids, dates, home areas | CC0 |
| [MusicBrainz supplementary data](https://musicbrainz.org/doc/MusicBrainz_Database), which includes tags and genres | Choosing the songs of each genre | CC BY-NC-SA 3.0: credit, no commercial use, same licence for works based on it |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | Which artists are in which group | CC0 |

Not confirmed yet:

- whether the statistics export and the answers of the ListenBrainz API are under the same CC0
  licence as the data dumps; no official page found says so for either;
- whether a list of songs chosen by tag counts as a work based on the supplementary data. Until this
  is clear, treat the genre lists as CC BY-NC-SA 3.0 and credit MusicBrainz.

The rules this project follows for its requests:
[ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/index.html),
[Wikidata](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual#Query_limits). It uses
version 2 of the Wikidata query service, because version 1 ends in June 2027.
