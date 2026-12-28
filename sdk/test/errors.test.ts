import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect } from 'node:net'
import { test } from 'node:test'

import { AddonError, type AddonFunctions } from '../src/index.ts'
import { ask, catchLog, createDeferred, open, start } from './support.ts'

test('an AddonError is answered as it is', async (t) => {
  const log = catchLog(t)
  const address = await start(t, {
    home: () => {
      throw new AddonError(429, 'Come back later')
    },
  })

  const reply = await ask(`${address}/v1/home`)

  assert.equal(reply.status, 429)
  assert.deepEqual(JSON.parse(reply.text), { error: 'Come back later' })
  assert.equal(log(), '')
})

test('an AddonError needs the status of an error', () => {
  assert.throws(() => new AddonError(200, 'Fine'), /400 to 599/)
  assert.throws(() => new AddonError(404.5, 'Odd'), RangeError)
})

test('any other error is logged and not told to the caller', async (t) => {
  const log = catchLog(t)
  const address = await start(t, {
    home: async () => {
      throw new Error('password is hunter2')
    },
  })

  const reply = await ask(`${address}/v1/home?access_token=secret`)

  assert.equal(reply.status, 500)
  assert.doesNotMatch(reply.text, /hunter2|\.ts/)
  assert.match(log(), /Test addon: GET \/v1\/home failed Error: password is hunter2/)
  assert.doesNotMatch(log(), /secret/)
})

test('an answer of the wrong kind is a mistake of the addon', async (t) => {
  const log = catchLog(t)
  const wrong: object = { stations: () => ({}), stream: () => 'https://example.com', search: () => [] }
  const address = await start(t, wrong as AddonFunctions)

  for (const path of ['stations', 'stream/1', 'search']) {
    assert.equal((await ask(`${address}/v1/${path}`)).status, 500, path)
  }
  assert.match(log(), /has to return a list[^]*\{ url \} or \{ file \}[^]*has to return an object/)
})

test('the signal fires when the caller leaves, and nothing is logged', async (t) => {
  const log = catchLog(t)
  const asked = createDeferred<AbortSignal>()
  const address = await start(t, {
    home: ({ signal }) => {
      asked.resolve(signal)
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    },
  })

  const { hostname, port } = new URL(address)
  const caller = connect(Number(port), hostname)
  caller.write('GET /v1/home HTTP/1.1\r\nHost: x\r\n\r\n')
  const signal = await asked.promise
  assert.equal(signal.aborted, false)

  caller.destroy()
  await once(signal, 'abort')
  await new Promise(setImmediate)
  assert.equal(log(), '')
})

test('a caller that leaves in the middle of its request is no error', async (t) => {
  const log = catchLog(t)
  const address = await start(t, { radio: () => [] })

  const { hostname, port } = new URL(address)
  const caller = connect(Number(port), hostname)
  caller.write('POST /v1/radio HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n{')
  await new Promise((resolve) => setTimeout(resolve, 50))
  caller.destroy()
  await new Promise((resolve) => setTimeout(resolve, 50))

  assert.equal(log(), '')
})

test('the signal stays quiet after a complete answer', async (t) => {
  let signalOfCall: AbortSignal | undefined
  const address = await start(t, {
    home: ({ signal }) => {
      signalOfCall = signal
      return []
    },
  })

  const answer = await open(`${address}/v1/home`)
  answer.resume()
  await once(answer, 'close')

  assert.equal(signalOfCall?.aborted, false)
})
