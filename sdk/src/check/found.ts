import { recordsOf, textOf } from './json.ts'
import type { Fields } from './json.ts'

export type Kind = 'songs' | 'albums' | 'artists' | 'playlists' | 'podcasts' | 'episodes' | 'stations'

export interface Picture {
  kind: Kind
  title: string
  address: string
}

const kindOfList: Record<string, Kind> = {
  songs: 'songs',
  videos: 'songs',
  albums: 'albums',
  singles: 'albums',
  artists: 'artists',
  similarArtists: 'artists',
  playlists: 'playlists',
  podcasts: 'podcasts',
  episodes: 'episodes',
  stations: 'stations',
}

/** What the addon listed so far. Later checks ask for these, so they need no ids of their own. */
export class Found {
  readonly #entries: Record<Kind, Fields[]> = {
    songs: [],
    albums: [],
    artists: [],
    playlists: [],
    podcasts: [],
    episodes: [],
    stations: [],
  }

  collect(answer: Fields | undefined): void {
    for (const holder of [answer, ...recordsOf(answer?.rows)]) this.#collectLists(holder)
  }

  /** Takes over what a search found, ahead of the rest: a listener opens those first. */
  collectFirst(answer: Fields | undefined): void {
    const earlier = structuredClone(this.#entries)
    for (const kind of Object.values(kindOfList)) this.#entries[kind] = []

    this.collect(answer)
    this.#collectLists(earlier)
  }

  first(kind: Kind): Fields | undefined {
    return this.#entries[kind][0]
  }

  firstId(kind: Kind): string | undefined {
    return textOf(this.first(kind), 'id')
  }

  isEmpty(): boolean {
    return Object.values(this.#entries).every((entries) => entries.length === 0)
  }

  pictures(): Picture[] {
    return Object.values(kindOfList)
      .filter((kind, index, kinds) => kinds.indexOf(kind) === index)
      .flatMap((kind) => this.#entries[kind].flatMap((entry) => pictureOf(kind, entry)))
  }

  #collectLists(holder: Fields | undefined): void {
    for (const [list, kind] of Object.entries(kindOfList)) {
      const usable = recordsOf(holder?.[list]).filter((entry) => textOf(entry, 'id') && titleOf(entry))
      this.#entries[kind].push(...usable)
    }
  }
}

export function titleOf(entry: Fields | undefined): string | undefined {
  return textOf(entry, 'title') ?? textOf(entry, 'name')
}

function pictureOf(kind: Kind, entry: Fields): Picture[] {
  const address = textOf(entry, 'artworkUrl')
  return address ? [{ kind, title: titleOf(entry) ?? '', address }] : []
}
