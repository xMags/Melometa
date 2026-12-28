import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { AddonFunction, AddonFunctions } from '../src/index.ts'
import { ask, askJson, catchLog, createDeferred, post, start } from './support.ts'

const song = { id: 'abc', title: 'Example Song', artists: ['Example Artist'] }
const page = { id: 'b1', title: 'Example Album', songs: [song] }
const row = { id: 'top', title: 'Top songs', songs: [song] }
const search = { songs: [song], top: 'songs' as const }
const moods = { moods: [{ id: 'chill', title: 'Chill' }] }
const mood = { title: 'Chill', rows: [] }
const show = { id: 'p1', title: 'Example Show', episodes: [] }

const everything: AddonFunctions = {
  match: () => [{ id: 'abc', title: 'Example Song' }],
  stream: () => null,
  prepare: () => {},
  download: () => null,
  skips: () => [{ startMs: 0, endMs: 10 }],
  search: () => search,
  artist: () => ({ id: 'a1', name: 'Example Artist' }),
  album: () => page,
  playlist: async () => page,
  podcasts: () => [{ id: 'p1', title: 'Example Show' }],
  podcast: () => show,
  stations: () => [{ id: 's1', name: 'Example FM' }],
  home: () => [row],
  moods: () => moods,
  mood: () => mood,
  radio: () => [song],
  import: () => page,
  lyrics: () => ({ text: 'First line' }),
}

test('every call answers in the shape of the protocol', async (t) => {
  const address = await start(t, everything)
  const title = post({ title: 'Example Song' })

  const expected: [string, unknown, ReturnType<typeof post>?][] = [
    ['match', { candidates: [{ id: 'abc', title: 'Example Song' }] }, title],
    ['skips/abc', { skips: [{ startMs: 0, endMs: 10 }] }],
    ['search?q=x', search],
    ['artists/a1', { id: 'a1', name: 'Example Artist' }],
    ['albums/b1', page],
    ['playlists/b1', page],
    ['podcasts', { podcasts: [{ id: 'p1', title: 'Example Show' }] }],
    ['podcasts/p1', show],
    ['stations', { stations: [{ id: 's1', name: 'Example FM' }] }],
    ['home', { rows: [row] }],
    ['moods', moods],
    ['moods/chill', mood],
    ['radio', { songs: [song] }, post({})],
    ['import', page, post({ url: 'https://example.com/playlist/1' })],
    ['lyrics', { text: 'First line' }, title],
  ]

  for (const [path, answer, details] of expected) {
    assert.deepEqual(await askJson(`${address}/v1/${path}`, details), answer, path)
  }
})

test('returning nothing is an empty list or a 404', async (t) => {
  const names = Object.keys(everything) as AddonFunction[]
  const nothing = Object.fromEntries(names.map((name) => [name, () => null]))
  const address = await start(t, nothing)

  assert.deepEqual(await askJson(`${address}/v1/match`, post({ title: 'x' })), { candidates: [] })
  assert.deepEqual(await askJson(`${address}/v1/radio`, post({})), { songs: [] })
  for (const list of ['skips/1', 'podcasts', 'stations', 'home']) {
    assert.equal((await ask(`${address}/v1/${list}`)).status, 200, list)
  }

  const missing = [
    'stream/1',
    'download/1',
    'search',
    'artists/1',
    'albums/1',
    'playlists/1',
    'podcasts/1',
    'moods',
    'moods/1',
  ]
  for (const path of missing) assert.equal((await ask(`${address}/v1/${path}`)).status, 404, path)

  assert.equal((await ask(`${address}/v1/lyrics`, post({ title: 'x' }))).status, 404)
  assert.equal((await ask(`${address}/v1/import`, post({ url: 'x' }))).status, 404)
})

test('a call without its function is a 404', async (t) => {
  const address = await start(t, { album: () => page })

  assert.equal((await ask(`${address}/v1/albums/b1`)).status, 200)
  assert.equal((await ask(`${address}/v1/artists/a1`)).status, 404)
  assert.equal((await ask(`${address}/v1/match`, post({ title: 'x' }))).status, 404)
})

test('functions get the parameters they know, and nothing for empty ones', async (t) => {
  const seen: object[] = []
  const remember = ({ signal, ...details }: { signal: AbortSignal }) => {
    assert.ok(signal instanceof AbortSignal)
    seen.push(details)
    return null
  }
  const address = await start(t, { ...everything, search: remember, stations: remember, mood: remember })

  await ask(`${address}/v1/search?unknown=1`)
  await ask(`${address}/v1/search?q=caf%C3%A9+one&country=in`)
  await ask(`${address}/v1/stations?country=&q=jazz`)
  await ask(`${address}/v1/moods/chill?country=in&language=hi`)

  assert.deepEqual(seen, [
    { q: '', country: undefined, key: undefined },
    { q: 'café one', country: 'in', key: undefined },
    { country: undefined, q: 'jazz', key: undefined },
    { id: 'chill', country: 'in', language: 'hi', key: undefined },
  ])
})

test('the details of a song arrive without fields of the wrong kind', async (t) => {
  const seen: object[] = []
  const remember = ({ signal, ...details }: { signal: AbortSignal }) => {
    seen.push(details)
    return null
  }
  const address = await start(t, { ...everything, match: remember, radio: remember })
  const nothing = { album: undefined, durationMs: undefined, musicBrainzId: undefined, key: undefined }

  await ask(`${address}/v1/match`, post({ title: 'One', durationMs: 'long', artists: ['A', 5], extra: true }))
  await ask(`${address}/v1/radio`, post({ artistId: 'a1' }))

  const noIds = { songId: undefined, albumId: undefined, playlistId: undefined }
  assert.deepEqual(seen, [
    { ...nothing, title: 'One', artists: ['A'] },
    { ...nothing, ...noIds, title: undefined, artists: [], artistId: 'a1' },
  ])
})

test('ids arrive as the addon gave them', async (t) => {
  const seen: string[] = []
  const address = await start(t, {
    album: ({ id }) => {
      seen.push(id)
      return null
    },
  })
  const ids = ['a/b', '100%', 'two words', '夜曲 ♪', '%2F', 'x?y#z', 'è'.repeat(200)]

  for (const id of ids) await ask(`${address}/v1/albums/${encodeURIComponent(id)}`)

  assert.deepEqual(seen, ids)
})

test('odd addresses are refused', async (t) => {
  const address = await start(t, everything)
  const status = async (path: string, method = 'GET') => (await ask(address + path, { method })).status

  assert.equal(await status('/v1/albums/%E0%A4%A'), 400)
  assert.equal(await status('/%'), 400)
  assert.equal(await status(`/v1/albums/${'x'.repeat(201)}`), 400)

  for (const path of [
    '/',
    '/v1',
    '/v1/albums',
    '/v1/albums/',
    '/v1/albums/a/b',
    '/v1/home/x',
    '/v2/home',
    '//v1/home',
  ]) {
    assert.equal(await status(path), 404, path)
  }
})

test('the wrong method names the right one', async (t) => {
  const address = await start(t, everything)

  const home = await ask(`${address}/v1/home`, post({}))
  assert.equal(home.status, 405)
  assert.equal(home.headers.allow, 'GET, HEAD')

  const match = await ask(`${address}/v1/match`)
  assert.equal(match.status, 405)
  assert.equal(match.headers.allow, 'POST')
})

test('HEAD gives the headers of GET', async (t) => {
  const address = await start(t, everything)

  const get = await ask(`${address}/v1/home`)
  const head = await ask(`${address}/v1/home`, { method: 'HEAD' })

  assert.equal(head.status, 200)
  assert.equal(head.text, '')
  assert.equal(head.headers['content-length'], String(get.bytes.length))
  assert.equal(head.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(head.headers['x-content-type-options'], 'nosniff')
})

test('request bodies have limits', async (t) => {
  const address = await start(t, everything)
  const status = async (path: string, body: string) =>
    (await ask(`${address}/v1/${path}`, { method: 'POST', body })).status

  for (const body of ['', 'nonsense', '[]', '"text"', 'null', '{}', '{"title":" "}', '{"title":5}']) {
    assert.equal(await status('match', body), 400, body)
  }
  assert.equal(await status('import', '{}'), 400)
  assert.equal(await status('lyrics', '{}'), 400)

  const padding = (size: number) => JSON.stringify({ title: 'x', padding: 'x'.repeat(size) })
  assert.equal(await status('match', padding(1024 * 1024 - 100)), 200)
  assert.equal(await status('match', padding(1024 * 1024)), 413)
  assert.equal(await status('match', padding(8 * 1024 * 1024)), 413)
})

test('prepare answers at once, goes on, and only logs its error', async (t) => {
  const log = catchLog(t)
  const work = createDeferred<void>()
  let signalOfWork: AbortSignal | undefined

  const address = await start(t, {
    stream: () => null,
    prepare: async ({ signal }) => {
      signalOfWork = signal
      await work.promise
      throw new Error('disk is full')
    },
  })

  const reply = await ask(`${address}/v1/prepare/abc`, { method: 'POST' })
  assert.equal(reply.status, 204)
  assert.equal(log(), '')

  work.resolve()
  await new Promise(setImmediate)
  assert.match(log(), /Test addon: preparing "abc" failed Error: disk is full/)
  assert.equal(signalOfWork?.aborted, false)
})
