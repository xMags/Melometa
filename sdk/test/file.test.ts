import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { ask, open, start } from './support.ts'

const SOUND = '0123456789'
const LARGE_SIZE = 20 * 1024 * 1024
let folder = ''

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'addon-file-'))
  await writeFile(join(folder, 'song.mp3'), SOUND)
  await writeFile(join(folder, 'empty.wav'), '')
  await writeFile(join(folder, 'large.flac'), Buffer.alloc(LARGE_SIZE))
})

after(() => rm(folder, { recursive: true }))

test('a whole file', async (t) => {
  const address = await start(t, { stream: ({ id }) => ({ file: join(folder, id) }) })

  const reply = await ask(`${address}/v1/stream/song.mp3`)
  assert.equal(reply.status, 200)
  assert.equal(reply.text, SOUND)
  assert.equal(reply.headers['content-type'], 'audio/mpeg')
  assert.equal(reply.headers['content-length'], '10')
  assert.equal(reply.headers['accept-ranges'], 'bytes')

  const head = await ask(`${address}/v1/stream/song.mp3`, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.text, '')
  assert.equal(head.headers['content-length'], '10')

  const empty = await ask(`${address}/v1/stream/empty.wav`)
  assert.equal(empty.status, 200)
  assert.equal(empty.headers['content-length'], '0')
})

test('ranges of a file', async (t) => {
  const address = await start(t, { stream: ({ id }) => ({ file: pathToFileURL(join(folder, id)) }) })
  const cases: [range: string, status: number, body: string, contentRange?: string][] = [
    ['bytes=2-4', 206, '234', 'bytes 2-4/10'],
    ['bytes=0-', 206, SOUND, 'bytes 0-9/10'],
    ['bytes=7-', 206, '789', 'bytes 7-9/10'],
    ['bytes=9-9', 206, '9', 'bytes 9-9/10'],
    ['bytes=8-500', 206, '89', 'bytes 8-9/10'],
    ['bytes=-3', 206, '789', 'bytes 7-9/10'],
    ['bytes=-500', 206, SOUND, 'bytes 0-9/10'],
    ['bytes=10-', 416, '', 'bytes */10'],
    ['bytes=-0', 416, '', 'bytes */10'],
    ['bytes=0-1,3-4', 200, SOUND],
    ['bytes=5-2', 200, SOUND],
    ['bytes=-', 200, SOUND],
    ['seconds=1-2', 200, SOUND],
  ]

  for (const [range, status, body, contentRange] of cases) {
    const reply = await ask(`${address}/v1/stream/song.mp3`, { headers: { Range: range } })

    assert.equal(reply.status, status, range)
    assert.equal(reply.text, body, range)
    assert.equal(reply.headers['content-range'], contentRange, range)
    assert.equal(reply.headers['content-length'], String(body.length), range)
  }

  const empty = await ask(`${address}/v1/stream/empty.wav`, { headers: { Range: 'bytes=0-' } })
  assert.equal(empty.status, 416)
})

test('a range of a file that changed since is the whole file', async (t) => {
  const address = await start(t, { stream: () => ({ file: join(folder, 'song.mp3') }) })
  const askSince = (changedOn: string) =>
    ask(`${address}/v1/stream/1`, { headers: { Range: 'bytes=0-1', 'If-Range': changedOn } })

  const { headers } = await ask(`${address}/v1/stream/1`)
  assert.equal((await askSince(headers['last-modified'] ?? '')).status, 206)
  assert.equal((await askSince('Mon, 01 Jan 2001 00:00:00 GMT')).status, 200)
})

test('a file that is not there', async (t) => {
  const address = await start(t, {
    stream: () => ({ file: join(folder, 'missing.mp3') }),
    download: () => ({ file: folder }),
  })

  assert.equal((await ask(`${address}/v1/stream/1`)).status, 404)
  assert.equal((await ask(`${address}/v1/download/1`)).status, 404)
})

test('a caller can leave a large file and come back', async (t) => {
  const address = await start(t, { stream: () => ({ file: join(folder, 'large.flac') }) })

  const answer = await open(`${address}/v1/stream/1`)
  answer.destroy()

  assert.equal((await ask(`${address}/v1/stream/1`)).bytes.length, LARGE_SIZE)
})
