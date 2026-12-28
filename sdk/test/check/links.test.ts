import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkAddon } from '../../src/check/index.ts'
import { formatReport } from '../../src/check/print.ts'
import { isInHomeNetwork } from '../../src/check/homeNetwork.ts'
import { check, KEY, sendJson, startAddon, textsOf } from './fixtureAddon.ts'
import type { Exchange } from './fixtureAddon.ts'

const program = fileURLToPath(new URL('../../src/cli.ts', import.meta.url))
const encodedKey = encodeURIComponent(KEY)

test('plain http is only for the home network', () => {
  const near = [
    'localhost',
    '127.0.0.1',
    '192.168.1.5',
    '10.0.0.2',
    '172.16.0.1',
    '100.64.0.1',
    '[::1]',
    '[fd00::1]',
    'nas',
    'nas.local',
    'nas.lan',
  ]
  const far = ['example.com', '8.8.8.8', '172.32.0.1', '192.169.0.1', '[2001:db8::1]', '10.example.com']
  assert.deepEqual(
    near.filter((host) => !isInHomeNetwork(host)),
    [],
  )
  assert.deepEqual(far.filter(isInHomeNetwork), [])
})

test('an address the app refuses is never asked', async () => {
  const report = await checkAddon({ link: 'http://music.example.com/my-key/manifest.json' })
  assert.equal(report.requests, 0)
  assert.equal(report.link, 'http://music.example.com/<key>/manifest.json')
  assert.match(textsOf(report, 'wrong').join(), /refuses http:\/\/ addresses outside the home network/)
})

test('a link without https:// is explained without repeating it', async () => {
  const report = await checkAddon({ link: 'music.example.com/my-key/manifest.json' })
  assert.deepEqual(textsOf(report, 'wrong'), ['This is not a full address.'])
  assert.ok(!JSON.stringify(report).includes('my-key'))
})

test('a wrong key and a missing key are told apart', async (test) => {
  const addon = await startAddon(test, { key: KEY })

  const wrongKey = await check(addon, { link: addon.address, key: 'another-key' })
  assert.deepEqual(textsOf(wrongKey, 'wrong'), ['The addon answers 401: it says that this key is wrong.'])

  const noKey = await check(addon, { link: addon.address })
  assert.deepEqual(textsOf(noKey, 'wrong'), ['The addon asks for a key, and there is none in what you gave.'])
})

test('a key that no call accepts is one mistake, and nothing else is asked', async (test) => {
  const accepts = (key: string | undefined, path: string) => path === '/manifest' && key !== undefined
  const report = await check(await startAddon(test, { key: KEY, accepts }))

  assert.deepEqual(textsOf(report, 'wrong'), [
    'The addon answers 401 to the key you gave, so it is wrong or no longer valid.',
  ])
  assert.deepEqual(textsOf(report, 'not checked'), [
    'Everything else: the addon needs a key that it accepts.',
  ])
})

test('nothing at the address is explained', async (test) => {
  const hangUp = ({ request }: Exchange) => void request.socket.destroy()
  const addon = await startAddon(test, { answers: { '/manifest': hangUp } })
  const report = await check(addon)

  const expected = 'The manifest: the addon hung up before its answer was complete.'
  assert.deepEqual(textsOf(report, 'wrong'), [expected])
})

test('the key is nowhere in what is shown, even when the addon repeats it', async (test) => {
  const artist = { id: '1', name: KEY, artworkUrl: `http://a.example/${encodedKey}` }
  const repeatKey = (exchange: Exchange) =>
    sendJson(exchange, {
      rows: [
        { id: KEY, title: KEY, category: KEY, songs: [] },
        { id: KEY, title: encodedKey, artists: [artist] },
      ],
    })
  const redirect = ({ response }: Exchange) => response.writeHead(302, { Location: `/${encodedKey}` }).end()
  const answers = { '/v1/home': repeatKey, '/v1/moods': redirect }
  const addon = await startAddon(test, { key: KEY, manifest: { name: `Addon ${KEY}` }, answers })

  const report = await check(addon)
  const shown = formatReport(report, true) + JSON.stringify(report)
  assert.ok(shown.includes('<key>'))
  for (const form of [KEY, encodedKey, encodedKey.toLowerCase()]) assert.ok(!shown.includes(form), form)
})

test('a very short key is hidden without tearing the words apart', async () => {
  const report = await checkAddon({ link: 'http://music.example.com/e/manifest.json' })
  assert.equal(report.link, 'http://music.example.com/<key>/manifest.json')
  assert.ok(!JSON.stringify(report.findings).includes('<key>'))
})

test('control characters of an addon never reach the terminal', async (test) => {
  const addon = await startAddon(test, { manifest: { name: 'Red \u001b[31maddon' } })
  assert.ok(!formatReport(await check(addon), false).includes('\u001b'))
})

test('the program ends with the code that says how it went', async (test) => {
  const good = await startAddon(test, { manifest: { capabilities: ['home'] } })
  const bad = await startAddon(test, { manifest: { capabilities: ['home'], contract: 2 } })

  const results = await Promise.all([
    runProgram('check', good.link),
    runProgram('check', bad.link, '--json'),
    runProgram('--help'),
    runProgram(),
    runProgram('check', good.link, '--unknown', KEY),
  ])

  assert.deepEqual(
    results.map(({ code }) => code),
    [0, 1, 0, 2, 2],
  )
  const [goodResult, badResult, , , mistyped] = results
  assert.match(goodResult?.output ?? '', /Everything works\. \d+ checks passed\.\n$/)
  assert.equal(JSON.parse(badResult?.output ?? '').count.wrong, 1)
  assert.ok(!mistyped?.output.includes(KEY))
})

function runProgram(...words: string[]): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [program, ...words])
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, output }))
  })
}
