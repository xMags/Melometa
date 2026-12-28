import type { IncomingMessage } from 'node:http'

import { AddonError } from './addonError.ts'
import type { Log } from './log.ts'
import { isJsonObject, readJsonObject, type JsonObject } from './requestBody.ts'
import type { AddonDefinition, AddonFunction, Answer, Caller, Sound, SongDetails } from './types.ts'

/** What came of a call, before it is sent. */
export type Outcome =
  { kind: 'json'; value: object } | { kind: 'sound'; sound: Sound } | { kind: 'none' | 'accepted' }

export interface CallInput {
  request: IncomingMessage
  id: string
  query: URLSearchParams
  caller: Caller
  log: Log
}

export interface Call {
  method: 'GET' | 'POST'

  /** What comes after `/v1/`. */
  group: string
  takesId: boolean

  /** The function of the addon that answers. Without it the call doesn't exist. */
  uses: AddonFunction
  run(addon: AddonDefinition, input: CallInput): Promise<Outcome>
}

const CALLS: Call[] = [
  {
    method: 'POST',
    group: 'match',
    takesId: false,
    uses: 'match',
    run: async (addon, { request, caller }) => {
      const song = readSong(await readJsonObject(request))
      return list('candidates', addon.match?.({ ...song, ...caller }))
    },
  },
  {
    method: 'POST',
    group: 'prepare',
    takesId: true,
    uses: 'prepare',
    run: async (addon, input) => {
      void prepareInBackground(addon, input)
      return { kind: 'accepted' }
    },
  },
  {
    method: 'GET',
    group: 'stream',
    takesId: true,
    uses: 'stream',
    run: (addon, { id, caller }) => sound(addon.stream?.({ id, ...caller })),
  },
  {
    method: 'GET',
    group: 'download',
    takesId: true,
    uses: 'download',
    run: (addon, { id, caller }) => sound(addon.download?.({ id, ...caller })),
  },
  {
    method: 'GET',
    group: 'skips',
    takesId: true,
    uses: 'skips',
    run: (addon, { id, caller }) => list('skips', addon.skips?.({ id, ...caller })),
  },
  {
    method: 'GET',
    group: 'search',
    takesId: false,
    uses: 'search',
    run: (addon, { query, caller }) => {
      const q = query.get('q') ?? ''
      return page(addon.search?.({ q, country: readParameter(query, 'country'), ...caller }))
    },
  },
  {
    method: 'GET',
    group: 'artists',
    takesId: true,
    uses: 'artist',
    run: (addon, input) => page(addon.artist?.(pageDetails(input))),
  },
  {
    method: 'GET',
    group: 'albums',
    takesId: true,
    uses: 'album',
    run: (addon, input) => page(addon.album?.(pageDetails(input))),
  },
  {
    method: 'GET',
    group: 'playlists',
    takesId: true,
    uses: 'playlist',
    run: (addon, input) => page(addon.playlist?.(pageDetails(input))),
  },
  {
    method: 'GET',
    group: 'podcasts',
    takesId: false,
    uses: 'podcasts',
    run: (addon, { query, caller }) =>
      list('podcasts', addon.podcasts?.({ country: readParameter(query, 'country'), ...caller })),
  },
  {
    method: 'GET',
    group: 'podcasts',
    takesId: true,
    uses: 'podcast',
    run: (addon, input) => page(addon.podcast?.(pageDetails(input))),
  },
  {
    method: 'GET',
    group: 'stations',
    takesId: false,
    uses: 'stations',
    run: (addon, { query, caller }) => {
      const country = readParameter(query, 'country')
      return list('stations', addon.stations?.({ country, q: readParameter(query, 'q'), ...caller }))
    },
  },
  {
    method: 'GET',
    group: 'home',
    takesId: false,
    uses: 'home',
    run: (addon, { query, caller }) =>
      list('rows', addon.home?.({ country: readParameter(query, 'country'), ...caller })),
  },
  {
    method: 'GET',
    group: 'moods',
    takesId: false,
    uses: 'moods',
    run: (addon, { query, caller }) => {
      const country = readParameter(query, 'country')
      return page(addon.moods?.({ country, language: readParameter(query, 'language'), ...caller }))
    },
  },
  {
    method: 'GET',
    group: 'moods',
    takesId: true,
    uses: 'mood',
    run: (addon, input) => {
      const language = readParameter(input.query, 'language')
      return page(addon.mood?.({ ...pageDetails(input), language }))
    },
  },
  {
    method: 'POST',
    group: 'radio',
    takesId: false,
    uses: 'radio',
    run: async (addon, { request, caller }) => {
      const body = await readJsonObject(request)

      const start = {
        songId: readText(body.songId),
        artistId: readText(body.artistId),
        albumId: readText(body.albumId),
        playlistId: readText(body.playlistId),
      }
      return list('songs', addon.radio?.({ ...start, ...readSongParts(body), ...caller }))
    },
  },
  {
    method: 'POST',
    group: 'import',
    takesId: false,
    uses: 'import',
    run: async (addon, { request, caller }) => {
      const url = readText((await readJsonObject(request)).url)
      if (!url) throw new AddonError(400, 'The request needs a url')

      return page(addon.import?.({ url, ...caller }))
    },
  },
  {
    method: 'POST',
    group: 'lyrics',
    takesId: false,
    uses: 'lyrics',
    run: async (addon, { request, caller }) => {
      const body = await readJsonObject(request)
      return page(addon.lyrics?.({ ...readSong(body), songId: readText(body.songId), ...caller }))
    },
  },
]

export function findCall(group: string | undefined, takesId: boolean): Call | undefined {
  return CALLS.find((call) => call.group === group && call.takesId === takesId)
}

async function list(name: string, answer: Answer<object[]>): Promise<Outcome> {
  const entries = (await answer) ?? []
  if (!Array.isArray(entries)) throw new TypeError('This function has to return a list')

  return { kind: 'json', value: { [name]: entries } }
}

async function page(answer: Answer<object>): Promise<Outcome> {
  const value = (await answer) ?? undefined
  if (value === undefined) return { kind: 'none' }
  if (!isJsonObject(value)) throw new TypeError('This function has to return an object')

  return { kind: 'json', value }
}

async function sound(answer: Answer<Sound>): Promise<Outcome> {
  const value = (await answer) ?? undefined
  if (value === undefined) return { kind: 'none' }
  if (!isJsonObject(value) || !('url' in value || 'file' in value)) {
    throw new TypeError('This function has to return { url } or { file }')
  }

  // `{ url: ADDRESSES[id] }` with an id that isn't in the list means that there is no such sound.
  const place = 'file' in value ? value.file : value.url
  return place ? { kind: 'sound', sound: value } : { kind: 'none' }
}

async function prepareInBackground(addon: AddonDefinition, { id, caller, log }: CallInput): Promise<void> {
  // The caller has its answer already and hangs up, which must not stop the work.
  const signal = new AbortController().signal

  try {
    await addon.prepare?.({ id, key: caller.key, signal })
  } catch (error) {
    log(`preparing ${JSON.stringify(id)} failed`, error)
  }
}

function pageDetails({ id, query, caller }: CallInput) {
  return { id, country: readParameter(query, 'country'), ...caller }
}

function readSong(body: JsonObject): SongDetails {
  const title = readText(body.title)
  if (!title) throw new AddonError(400, 'The request needs a title')

  return { ...readSongParts(body), title }
}

function readSongParts(body: JsonObject) {
  return {
    title: readText(body.title),
    artists: Array.isArray(body.artists) ? body.artists.filter(isText) : [],
    album: readText(body.album),
    durationMs: typeof body.durationMs === 'number' ? body.durationMs : undefined,
    musicBrainzId: readText(body.musicBrainzId),
  }
}

function readParameter(query: URLSearchParams, name: string): string | undefined {
  return readText(query.get(name))
}

function readText(value: unknown): string | undefined {
  return isText(value) ? value : undefined
}

/** Empty text says as little as no text. */
function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}
