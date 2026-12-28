import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { IncomingMessage, RequestListener } from 'node:http'
import { test, type TestContext } from 'node:test'

import type { Sound } from '../src/index.ts'
import { ask, catchLog, createDeferred, listen, open, start } from './support.ts'

const SOUND = '0123456789'

test('a redirect is followed, and only what matters is passed on', async (t) => {
  const seen: IncomingMessage['headers'][] = []
  const target = await listen(t, (request, response) => {
    seen.push(request.headers)
    const headers = { 'Content-Type': 'audio/mpeg', 'Content-Length': 10, ETag: '"1"', 'Set-Cookie': 'a=b' }
    response.writeHead(200, headers).end(SOUND)
  })
  const first = await listen(t, (request, response) => {
    seen.push(request.headers)
    if (request.url === '/start') response.writeHead(302, { Location: '/next' }).end('moved')
    else response.writeHead(307, { Location: `${target}/sound` }).end()
  })

  const headers = { Authorization: 'Bearer of-the-source', 'X-Source': 'yes' }
  const address = await start(
    t,
    { stream: () => ({ url: `${first}/start`, headers }) },
    { key: 'of-the-caller' },
  )
  const reply = await ask(`${address}/v1/stream/1`, {
    headers: { Authorization: 'Bearer of-the-caller', Cookie: 'private=1', 'User-Agent': 'the app' },
  })

  assert.equal(reply.status, 200)
  assert.equal(reply.text, SOUND)
  assert.equal(reply.headers['content-type'], 'audio/mpeg')
  assert.equal(reply.headers['content-length'], '10')
  assert.equal(reply.headers.etag, '"1"')
  assert.equal(reply.headers['set-cookie'], undefined)

  assert.equal(seen.length, 3)
  assert.doesNotMatch(JSON.stringify(seen), /of-the-caller|private|the app/)
  assert.deepEqual(
    seen.map((sent) => sent['x-source']),
    ['yes', 'yes', 'yes'],
  )
  assert.deepEqual(
    seen.map((sent) => sent['accept-encoding']),
    ['identity', 'identity', 'identity'],
  )

  // The key of one host is not for the next one.
  assert.deepEqual(
    seen.map((sent) => sent.authorization !== undefined),
    [true, true, false],
  )
})

test('a range goes to the source and its answer comes back', async (t) => {
  const address = await relay(t, (request, response) => {
    if (request.headers.range === 'bytes=50-') {
      response.writeHead(416, { 'Content-Range': 'bytes */10', 'Content-Type': 'text/html' }).end('no')
      return
    }

    assert.equal(request.headers['if-range'], '"1"')
    response.writeHead(206, {
      'Content-Range': 'bytes 2-4/10',
      'Content-Length': 3,
      'Accept-Ranges': 'bytes',
    })
    response.end('234')
  })

  const part = await ask(address, { headers: { Range: 'bytes=2-4', 'If-Range': '"1"' } })
  assert.equal(part.status, 206)
  assert.equal(part.text, '234')
  assert.equal(part.headers['content-range'], 'bytes 2-4/10')
  assert.equal(part.headers['accept-ranges'], 'bytes')

  const outside = await ask(address, { headers: { Range: 'bytes=50-' } })
  assert.equal(outside.status, 416)
  assert.equal(outside.headers['content-range'], 'bytes */10')
})

test('an endless station plays at once, and stops when the caller leaves', async (t) => {
  const log = catchLog(t)
  const station = await startStation(t)
  const answer = await open(station.address)

  assert.equal(answer.statusCode, 200)
  assert.equal(answer.headers['content-length'], undefined)
  for (let chunks = 0; chunks < 3; chunks++) await once(answer, 'data')

  answer.destroy()
  await station.left
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(log(), '')
})

test('HEAD does not leave the source open', async (t) => {
  const station = await startStation(t)

  const reply = await ask(station.address, { method: 'HEAD' })

  assert.equal(reply.status, 200)
  assert.equal(reply.headers['content-type'], 'audio/mpeg')
  await station.left
})

test('headers arrive before the first sound', async (t) => {
  const left = createDeferred<void>()
  const address = await relay(t, (_, response) => {
    response.writeHead(200, { 'Content-Type': 'audio/aac' }).flushHeaders()
    response.on('close', left.resolve)
  })

  const answer = await open(address)

  assert.equal(answer.headers['content-type'], 'audio/aac')
  answer.destroy()
  await left.promise
})

test('a caller that leaves before the source answers ends the wait', async (t) => {
  const log = catchLog(t)
  const asked = createDeferred<IncomingMessage>()
  const address = await relay(t, (request) => asked.resolve(request))

  const leaving = new AbortController()
  const reply = fetch(address, { signal: leaving.signal })
  const request = await asked.promise
  leaving.abort()

  await assert.rejects(reply)
  if (!request.destroyed) await new Promise((resolve) => request.once('close', resolve))
  assert.equal(log(), '')
})

test('what is not sound is refused, with the reason for the author', async (t) => {
  const log = catchLog(t)
  const answerWith =
    (status: number, type: string): RequestListener =>
    (_, response) => {
      response.writeHead(status, { 'Content-Type': type }).end('text')
    }
  const refused: [RequestListener, RegExp][] = [
    [answerWith(200, 'text/html; charset=utf-8'), /\/sound answered with a web page, not with sound/],
    [answerWith(200, 'application/vnd.apple.mpegurl'), /answered with a list of files, not with sound/],
    [answerWith(403, 'audio/mpeg'), /answered with the error 403/],
    [(_, response) => response.writeHead(200, { 'Content-Encoding': 'gzip' }).end('x'), /packed as gzip/],
    [(_, response) => response.writeHead(302, { Location: '/sound' }).end(), /redirects too many times/],
    [
      (_, response) => response.writeHead(302, { Location: 'file:///etc/hosts' }).end(),
      /only addresses with http/,
    ],
    [(request) => request.socket.destroy(), /can't be reached/],
  ]

  for (const [listener, reason] of refused) {
    const reply = await ask(await relay(t, listener))
    assert.equal(reply.status, 502, String(reason))
    assert.match(log().split('\n').at(-1) ?? '', reason)
  }
  assert.doesNotMatch(log(), /source-secret/)
})

test('a source that is not running, and addresses of other kinds', async (t) => {
  const log = catchLog(t)
  const sounds: Record<string, Sound> = {
    refused: { url: 'http://127.0.0.1:1/' },
    file: { url: 'file:///etc/hosts' },
    nonsense: { url: 'nonsense' },
  }
  const address = await start(t, { stream: ({ id }) => sounds[id] ?? { url: '' } })

  for (const id of Object.keys(sounds))
    assert.equal((await ask(`${address}/v1/stream/${id}`)).status, 502, id)
  assert.match(log(), /ECONNREFUSED[^]*only addresses with http[^]*only addresses with http/)

  assert.equal((await ask(`${address}/v1/stream/unknown`)).status, 404)
})

test('a source that breaks off cuts the answer off too', async (t) => {
  const log = catchLog(t)
  const address = await relay(t, (_, response) => {
    response.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': 10 })
    response.write('012', () => response.destroy())
  })

  await assert.rejects(ask(address))
  assert.match(log(), /the sound broke off/)
})

/** An addon whose sound comes from the listener. Gives back the address of that sound. */
async function relay(t: TestContext, listener: RequestListener): Promise<string> {
  const source = await listen(t, listener)
  const address = await start(t, { stream: () => ({ url: `${source}/sound?key=source-secret` }) })
  return `${address}/v1/stream/1`
}

async function startStation(t: TestContext): Promise<{ address: string; left: Promise<void> }> {
  const left = createDeferred<void>()

  const address = await relay(t, (_, response) => {
    response.writeHead(200, { 'Content-Type': 'audio/mpeg' })
    const timer = setInterval(() => response.write('sound'), 5)

    response.on('close', () => {
      clearInterval(timer)
      left.resolve()
    })
  })
  return { address, left: left.promise }
}
