import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { CheckOptions } from '../../src/check/index.ts'
import { check, KEY, sendJson, sendSound, startAddon, textsOf } from './fixtureAddon.ts'
import type { AddonOptions, Exchange } from './fixtureAddon.ts'
import { makeFragmentedMp4, makeMp3, makeWav } from './sounds.ts'

interface Broken {
  addon: AddonOptions
  options?: Partial<CheckOptions>
  wrong: string[]
}

const song = { id: 'song-1', title: 'Example Song', artists: ['Example Artist'] }

const brokenAddons: Record<string, Broken> = {
  'a song without a title': {
    addon: answering('/v1/search', (exchange) =>
      sendJson(exchange, { songs: [song, { ...song, title: undefined }] }),
    ),
    wrong: ['The search for "Example": songs[1] has no "title".'],
  },
  'a wrong key that gets in': {
    addon: { key: KEY, accepts: (key) => key !== undefined },
    wrong: [
      '/v1/match answers 400 instead of 401 with a wrong key.',
      '/v1/stream answers 404 instead of 401 with a wrong key.',
    ],
  },
  'one call that forgets the key': {
    addon: { key: KEY, accepts: (key, path) => key === KEY || path.startsWith('/v1/stream') },
    wrong: [
      '/v1/stream answers 404 instead of 401 without a key.',
      '/v1/stream answers 404 instead of 401 with a wrong key.',
    ],
  },
  'a redirect': {
    addon: answering('/v1/home', ({ response }) => response.writeHead(302, { Location: '/home' }).end()),
    wrong: [
      'Home: the answer is a redirect (302) to another path on the same server, ' +
        'and the app never follows one.',
    ],
  },
  'a song without Range': {
    addon: answering('/v1/stream/song-1', ({ response }) =>
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(makeMp3(40)),
    ),
    wrong: ['The song: asked for a part (Range: bytes=0-1023), it answers 200 instead of 206.'],
  },
  'a range from the wrong place': {
    addon: answering('/v1/stream/song-1', (exchange) => {
      const isMiddle = exchange.request.headers.range?.startsWith('bytes=0-') === false
      sendSound(exchange, 'audio/mpeg', isMiddle ? makeMp3(40).fill(1) : makeMp3(40))
    }),
    wrong: ['The song: asked for a part (Range: bytes=8340-9363), it sends other bytes than those.'],
  },
  'a fragmented MP4': {
    addon: answering('/v1/stream/song-1', (exchange) =>
      sendSound(exchange, 'audio/mp4', makeFragmentedMp4()),
    ),
    wrong: [
      'The song: the MP4 is fragmented (cut into parts with an index each), ' +
        'and Windows ends those at once.',
    ],
  },
  'a page instead of sound': {
    addon: answering('/v1/stream/song-1', ({ response }) =>
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Oops</h1>'),
    ),
    wrong: ['The song: it is sent as "text/html", which isn\'t sound.'],
  },
  'a page that is labelled as sound': {
    addon: answering('/v1/stream/song-1', (exchange) =>
      sendSound(exchange, 'audio/mpeg', Buffer.from('<h1>Oops</h1>')),
    ),
    wrong: ["The song: its first bytes aren't those of MP3, AAC, MP4, FLAC, Ogg, WebM or WAV."],
  },
  'a list of addresses instead of a station': {
    addon: answering('/v1/stream/station-1', ({ response }) =>
      response.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' }).end('#EXTM3U'),
    ),
    wrong: ['The station: it is a list of addresses (HLS or DASH) instead of the sound itself.'],
  },
  'a station that ends': {
    addon: answering('/v1/stream/station-1', ({ response }) => {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' })
      response.write(makeMp3(2))
      response.end()
    }),
    wrong: ['The station stopped after 834 bytes.'],
  },
  "a station in a form that live radio can't have": {
    addon: answering('/v1/stream/station-1', ({ response }) =>
      response.writeHead(200, { 'Content-Type': 'audio/wav' }).end(makeWav(100)),
    ),
    wrong: ['The station is sent as WAV, but live radio has to be MP3 or AAC.'],
  },
  'a capability without stream': {
    addon: { manifest: { capabilities: ['match', 'home'] } },
    wrong: ['"match" is in "capabilities", but "stream" isn\'t. The app takes "match" as not there.'],
  },
  'a crash on an odd link': {
    addon: answering('/v1/import', (exchange) => sendJson(exchange, {}, 500)),
    wrong: ['A link that no addon can read is answered with 500 instead of 400.'],
  },
  'an answer that takes too long': {
    addon: answering('/v1/home', () => {}),
    options: { limits: { home: { waitMs: 100, maxBytes: 1000 } } },
    wrong: ['Home: there was no full answer within 0.1 seconds, and the app waits no longer.'],
  },
  'an answer that is too large': {
    addon: answering('/v1/home', (exchange) => sendJson(exchange, { rows: [], more: 'a'.repeat(3000) })),
    options: { limits: { home: { waitMs: 5000, maxBytes: 2048 } } },
    wrong: ['Home: the answer is larger than 2 KB, and the app reads no more than that.'],
  },
  "a logo that isn't there": {
    addon: answering('/logo.svg', (exchange) => sendJson(exchange, {}, 404)),
    wrong: ["The logo doesn't open without the key: the answer is 404."],
  },
  'another version of the protocol': {
    addon: { manifest: { contract: 2 } },
    wrong: ['The manifest: contract must be 1, but it is 2.'],
  },
  'JSON with another label': {
    addon: answering('/v1/moods', ({ response }) =>
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('{"moods":[]}'),
    ),
    wrong: ['The list of moods: the answer is labelled "text/plain" instead of JSON.'],
  },
  'an album page that is gone': {
    addon: answering('/v1/albums/album-1', (exchange) => sendJson(exchange, {}, 404)),
    wrong: ['The album page: it answers 404 (not there).'],
  },
  'artwork on another host without https': {
    addon: answering('/v1/home', (exchange) => {
      const songs = [{ ...song, artworkUrl: 'http://pictures.example.com/1.jpg' }]
      sendJson(exchange, { rows: [{ id: 'top', title: 'Top', songs }] })
    }),
    wrong: ['The artwork of "Example Song" is neither at https:// nor on the addon\'s own host.'],
  },
}

describe('one mistake is named, and nothing else', { concurrency: true }, () => {
  for (const [mistake, { addon: addonOptions, options, wrong }] of Object.entries(brokenAddons)) {
    test(mistake, async (test) => {
      const addon = await startAddon(test, addonOptions)
      const report = await check(addon, options)

      assert.deepEqual(textsOf(report, 'wrong'), wrong)

      const withoutFix = report.findings.filter(({ status, fix }) => status === 'wrong' && !fix)
      assert.deepEqual(withoutFix, [])
    })
  }
})

test('an addon that forgot its key altogether gets a warning', async (test) => {
  const addon = await startAddon(test, { manifest: { needsKey: true } })
  const report = await check(addon)

  assert.equal(report.count.wrong, 0)
  assert.deepEqual(textsOf(report, 'warning'), [
    'It works without a key, so anybody who knows the address can use it.',
  ])
})

test('Home rows that the app leaves out are named', async (test) => {
  const rows = Array.from({ length: 21 }, (_, index) => ({ id: `row-${index}`, title: 'Row', songs: [song] }))
  const answers = {
    '/v1/home': (exchange: Exchange) =>
      sendJson(exchange, { rows: [...rows, { id: 'row-0', title: 'Nothing', songs: [] }] }),
  }
  const addon = await startAddon(test, { answers })

  assert.deepEqual(textsOf(await check(addon), 'warning'), [
    'There are 22 rows, and the app shows only the first 20.',
    '22 rows have no "category", and the app shows at most 6 of those.',
    'Several rows have the id "row-0".',
    'The row "Nothing" is empty, and the app leaves it out.',
  ])
})

test('a link that shows nothing is only a warning', async (test) => {
  const answers = { '/manifest.json': (exchange: Exchange) => sendJson(exchange, {}, 404) }
  const report = await check(await startAddon(test, { answers }))
  assert.equal(report.count.wrong, 0)
  assert.equal(report.count.warning, 1)
})

test('an unknown capability is only a warning', async (test) => {
  const capabilities = ['lyrics', 'lyric']
  const report = await check(await startAddon(test, { manifest: { capabilities } }))
  assert.equal(report.count.wrong, 0)
  assert.match(textsOf(report, 'warning').join(), /ignores them: lyric\./)
})

function answering(path: string, answer: (exchange: Exchange) => void): AddonOptions {
  return { answers: { [path]: answer } }
}
