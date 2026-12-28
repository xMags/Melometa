import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAddon } from '../../src/check/index.ts'
import { formatReport } from '../../src/check/print.ts'
import { check, KEY, sendJson, startAddon, textsOf } from './fixtureAddon.ts'
import type { Exchange } from './fixtureAddon.ts'

const MOST_REQUESTS = 40

test('an addon that can do everything passes every check', async (test) => {
  const addon = await startAddon(test, { key: KEY })
  const report = await check(addon)

  const { wrong, warning, 'not checked': notChecked } = report.count
  assert.deepEqual({ wrong, warning, notChecked }, { wrong: 0, warning: 0, notChecked: 0 })
  assert.match(formatReport(report, false), /Everything works\. \d+ checks passed\.$/)
})

test('the checker is gentle', async (test) => {
  const addon = await startAddon(test, { key: KEY })
  const report = await check(addon)

  assert.equal(report.requests, addon.calls.length)
  assert.ok(report.requests <= MOST_REQUESTS, `${report.requests} requests`)
  assert.equal(addon.calls.filter((call) => call.endsWith('/v1/search')).length, 1)
})

test('the key can be given apart from the address', async (test) => {
  const addon = await startAddon(test, { key: KEY })
  const report = await check(addon, { link: addon.address, key: KEY })
  assert.deepEqual(textsOf(report, 'wrong'), [])
  assert.equal(report.link, addon.address)
})

test('live radio without a key passes', async (test) => {
  const addon = await startAddon(test, { manifest: { capabilities: ['stations', 'stream'] } })
  const report = await check(addon)

  assert.deepEqual([...textsOf(report, 'wrong'), ...textsOf(report, 'warning')], [])
  assert.ok(textsOf(report, 'ok').includes('It works without a key, as the manifest says.'))
  assert.ok(textsOf(report, 'ok').includes('The station plays, as MP3, and keeps sending.'))
  assert.ok(!addon.calls.some((call) => call.includes('/v1/search')), "It asked for what isn't offered")
})

test('lyrics alone pass, tried with the query', async (test) => {
  const addon = await startAddon(test, { key: KEY, manifest: { capabilities: ['lyrics'] } })
  const report = await check(addon, { query: 'Example Song' })

  assert.deepEqual([...textsOf(report, 'wrong'), ...textsOf(report, 'warning')], [])
  assert.ok(textsOf(report, 'ok').includes('Lyrics: the answer is as the protocol says.'))
})

test('having no lyrics for a song is fine', async (test) => {
  const answers = { '/v1/lyrics': (exchange: Exchange) => sendJson(exchange, {}, 404) }
  const addon = await startAddon(test, { answers })
  assert.deepEqual(textsOf(await check(addon), 'wrong'), [])
})

test("what can't be tried is said, not failed", async (test) => {
  const addon = await startAddon(test, { manifest: { capabilities: ['lyrics', 'search'] } })
  const report = await check(addon)
  assert.equal(report.count.wrong, 0)
  assert.match(textsOf(report, 'not checked').join('\n'), /Search: there is nothing to try it with/)
})

test('a check can be stopped', async (test) => {
  const addon = await startAddon(test)
  await assert.rejects(checkAddon({ link: addon.link, signal: AbortSignal.abort() }), { name: 'AbortError' })
})
