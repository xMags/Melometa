import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { AddonFunctions } from '../src/index.ts'
import { ask, askJson, catchLog, post, start } from './support.ts'

const KEY = 'kéy with / and %'

test('an addon without keys says so and ignores any', async (t) => {
  const seen: (string | undefined)[] = []
  const address = await start(t, remembersKeys(seen))

  const manifest = { name: 'Test addon', contract: 1, capabilities: ['home'], needsKey: false }
  assert.deepEqual(await askJson(`${address}/manifest`), manifest)
  assert.deepEqual(await askJson(`${address}/manifest.json?access_token=any`), manifest)
  assert.equal((await ask(`${address}/any/manifest.json`)).status, 404)

  assert.equal((await ask(`${address}/v1/home?access_token=any`)).status, 200)
  assert.deepEqual(seen, [undefined])
})

test('a key counts in the header and in the address', async (t) => {
  const seen: (string | undefined)[] = []
  const key = 'secret-1'
  const address = await start(t, remembersKeys(seen), { key })
  const status = async (query: string, authorization?: string) => {
    const headers = authorization === undefined ? {} : { Authorization: authorization }
    return (await ask(`${address}/v1/home${query}`, { headers })).status
  }

  assert.equal(await status('', `Bearer ${key}`), 200)
  assert.equal(await status('', `bEARER ${key}`), 200)
  assert.equal(await status(`?access_token=${key}`), 200)
  assert.equal(await status(`?access_token=${key}`, 'Basic abc'), 200)
  assert.deepEqual(seen, [key, key, key, key])

  assert.equal(await status(''), 401)
  assert.equal(await status('?access_token='), 401)
  assert.equal(await status('?access_token=secret-2'), 401)
  assert.equal(await status('', 'Bearer secret-11'), 401)
  assert.equal(await status('', key), 401)
})

test('the key is checked before anything else', async (t) => {
  const address = await start(t, { stream: () => null, match: () => [] }, { key: KEY })

  for (const path of [
    '/v1',
    '/v1/nothing',
    '/v1/stream/%',
    `/v1/stream/${'x'.repeat(300)}`,
    '/v1/home',
    '/v1/match',
  ]) {
    assert.equal((await ask(address + path)).status, 401, path)
  }
  assert.equal(
    (await ask(`${address}/v1/match`, { method: 'POST', body: 'x'.repeat(2_000_000) })).status,
    401,
  )
})

test('an empty match tells a good key from a wrong one', async (t) => {
  const address = await start(t, { stream: () => null, match: () => [] }, { key: 'good' })
  const status = async (key: string) =>
    (await ask(`${address}/v1/match`, { ...post({}), headers: { Authorization: `Bearer ${key}` } })).status

  assert.equal(await status('good'), 400)
  assert.equal(await status('wrong'), 401)
})

test('the manifest answers without a key but not to a wrong one', async (t) => {
  const address = await start(t, { home: () => [] }, { key: KEY })
  const status = async (path: string) => (await ask(address + path)).status
  const encoded = encodeURIComponent(KEY)

  assert.deepEqual(await askJson(`${address}/manifest`), {
    name: 'Test addon',
    contract: 1,
    capabilities: ['home'],
  })
  for (const path of ['/manifest.json', `/manifest?access_token=${encoded}`, `/${encoded}/manifest.json`]) {
    assert.equal(await status(path), 200, path)
  }
  for (const path of ['/manifest?access_token=no', '/manifest.json?access_token=no', '/no/manifest.json']) {
    assert.equal(await status(path), 401, path)
  }

  // The app asks this to find out whether what it holds is an address without a key.
  assert.equal(await status(`/${encoded}/manifest`), 404)
  assert.equal((await ask(`${address}/manifest`, { method: 'HEAD' })).status, 200)
  assert.equal((await ask(`${address}/manifest`, { method: 'POST' })).status, 405)
})

test('a function can check keys', async (t) => {
  const log = catchLog(t)
  const seen: (string | undefined)[] = []
  const key = async (sent: string) => {
    if (sent === 'broken') throw new Error('no database')
    return sent.startsWith('user-')
  }
  const address = await start(t, remembersKeys(seen), { key })
  const status = async (path: string) => (await ask(address + path)).status

  assert.equal(await status('/v1/home?access_token=user-1'), 200)
  assert.equal(await status('/v1/home?access_token=other'), 401)
  assert.equal(await status('/v1/home'), 401)
  assert.deepEqual(seen, ['user-1'])
  assert.equal(log(), '')

  assert.equal(await status('/broken/manifest.json'), 500)
  assert.match(log(), /no database/)
  assert.doesNotMatch(log(), /broken\/manifest/)
})

function remembersKeys(seen: (string | undefined)[]): AddonFunctions {
  return {
    home: ({ key }) => {
      seen.push(key)
      return []
    },
  }
}
