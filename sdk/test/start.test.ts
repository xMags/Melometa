import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

import {
  addonHandler,
  createAddon,
  serve,
  type Addon,
  type AddonDefinition,
  type AddonFunctions,
  type HandlerOptions,
  type ServeOptions,
} from '../src/index.ts'
import { askJson, catchLog, listen, makeAddon, start } from './support.ts'

const nothing = () => null

test('capabilities come from the functions', async (t) => {
  const capabilities = async (functions: AddonFunctions) => {
    const manifest = await askJson(`${await start(t, functions)}/manifest`)
    return (manifest as { capabilities: string[] }).capabilities
  }

  assert.deepEqual(await capabilities({ lyrics: nothing }), ['lyrics'])
  assert.deepEqual(await capabilities({ stations: nothing, stream: nothing }), ['stream', 'stations'])
  assert.deepEqual(await capabilities({ playlist: nothing, moods: nothing, mood: nothing }), [
    'pages',
    'moods',
  ])

  const all = {
    match: nothing,
    stream: nothing,
    prepare: () => {},
    download: nothing,
    skips: nothing,
    search: nothing,
    artist: nothing,
    album: nothing,
    playlist: nothing,
    podcasts: nothing,
    podcast: nothing,
    stations: nothing,
    home: nothing,
    moods: nothing,
    mood: nothing,
    radio: nothing,
    import: nothing,
    lyrics: nothing,
  }
  assert.deepEqual(await capabilities(all), [
    'match',
    'stream',
    'prepare',
    'download',
    'skips',
    'search',
    'pages',
    'podcasts',
    'stations',
    'home',
    'moods',
    'radio',
    'import',
    'lyrics',
  ])
})

test('mistakes are named at the start', () => {
  const mistakes: [object, RegExp][] = [
    [{}, /needs a name/],
    [{ name: ' ', stream: nothing }, /needs a name/],
    [{ name: 'x'.repeat(61), stream: nothing }, /name is too long/],
    [{ name: 'Empty' }, /"Empty" doesn't offer anything yet/],
    [
      { name: 'A', stream: nothing, podcasts: nothing },
      /`podcasts` doesn't work alone. Add a `podcast` function/,
    ],
    [
      { name: 'A', stream: nothing, podcast: nothing },
      /`podcast` doesn't work alone. Add a `podcasts` function/,
    ],
    [{ name: 'A', album: nothing, moods: nothing }, /Add a `mood` function/],
    [{ name: 'A', album: nothing, mood: nothing }, /Add a `moods` function/],
    [{ name: 'A', moods: nothing, mood: nothing }, /Add an `artist`, `album` or `playlist` function/],
    [{ name: 'A', podcasts: nothing, podcast: nothing }, /Add a `stream` function/],
    [{ name: 'A', stream: nothing, logo: './missing.svg' }, /missing\.svg can't be read/],
    [{ name: 'A', stream: nothing, logo: './logo.gif' }, /PNG, JPEG, WebP or SVG/],
    [{ name: 'A', stream: nothing, logo: 'http://example.com/a.png' }, /https:\/\//],
  ]
  for (const name of ['match', 'prepare', 'download', 'skips', 'stations']) {
    mistakes.push([
      { name: 'A', [name]: nothing },
      new RegExp(`\`${name}\` doesn't work alone. Add a \`stream\``),
    ])
  }

  for (const [definition, message] of mistakes) {
    assert.throws(() => addonHandler(makeAddon(definition as AddonDefinition)), message)
  }
})

test('mistakes in adding a function are named where they are made', () => {
  const addon = createAddon({ name: 'A' }).stream(nothing)

  assert.throws(() => addon.stations([] as never), /`addon.stations` takes a function/)
  assert.throws(() => addon.stream(nothing), /`addon.stream` is there twice/)

  addonHandler(addon)
  assert.throws(() => addon.stations(nothing), /`addon.stations` comes too late/)
})

test('only an addon can be served', () => {
  assert.throws(() => addonHandler({ name: 'A', stream: nothing } as unknown as Addon), /createAddon/)
})

test('a key that is there but empty stops the start instead of letting everybody in', () => {
  const addon = createAddon({ name: 'A' }).stream(nothing)
  const missingSetting = { key: undefined } as unknown as HandlerOptions

  for (const options of [{ key: '' }, { key: ' ' }, missingSetting]) {
    assert.throws(() => addonHandler(addon, options), /key is empty/)
  }
  assert.doesNotThrow(() => addonHandler(addon, {}))
})

test('serve prints a link that works', async (t) => {
  const { address, link, printed } = await serveQuietly(t, { key: 'a/b c' })

  assert.equal(link, `${address}/a%2Fb%20c/manifest.json`)
  assert.equal(printed(), `Kitchen radio is running. Add it in Last Music Player with this link: ${link}`)
  assert.deepEqual(await askJson(link), { name: 'Kitchen radio', contract: 1, capabilities: ['lyrics'] })
})

test('the link fits the options', async (t) => {
  const keyless = await serveQuietly(t, {})
  assert.equal(keyless.link, `${keyless.address}/manifest.json`)

  const checked = await serveQuietly(t, { key: () => true })
  assert.equal(checked.link, `${checked.address}/<key>/manifest.json`)

  const behindProxy = await serveQuietly(t, { key: 'k', publicUrl: 'https://music.example.com/radio/' })
  assert.equal(behindProxy.link, 'https://music.example.com/radio/k/manifest.json')
  assert.match(behindProxy.address, /^http:\/\/127\.0\.0\.1:\d+$/)

  const openToHome = await serveQuietly(t, { host: '0.0.0.0' })
  assert.doesNotMatch(openToHome.link, /0\.0\.0\.0/)
})

test('a port that is taken gives a plain message', async (t) => {
  const port = Number(new URL(await listen(t, () => {})).port)

  const message = await failToServe(t, { port })

  assert.equal(
    message,
    `Port ${port} is already in use. Stop the program that uses it, or choose another \`port\`.`,
  )
})

test('serve refuses a public address that is none', async (t) => {
  assert.match(await failToServe(t, { publicUrl: 'music.example.com' }), /has to be a full address/)
})

test('close ends what is still being sent', async (t) => {
  const { address, close } = await serveQuietly(t, {}, () => new Promise(() => {}))
  const waiting = askJson(`${address}/v1/lyrics`, { method: 'POST', body: '{"title":"x"}' })
  const failed = assert.rejects(waiting)

  await new Promise((resolve) => setTimeout(resolve, 50))
  await close()
  await failed
})

async function serveQuietly(
  t: TestContext,
  options: ServeOptions,
  lyrics: NonNullable<AddonFunctions['lyrics']> = nothing,
) {
  const { mock } = t.mock.method(console, 'log', () => {})
  const running = await serve(makeAddon({ name: 'Kitchen radio', lyrics }), { port: 0, ...options })
  t.after(running.close)
  mock.restore()

  return { ...running, printed: () => mock.calls.map((call) => call.arguments.join(' ')).join('\n') }
}

/** Gives back the line that the author reads. */
async function failToServe(t: TestContext, options: ServeOptions): Promise<string> {
  const log = catchLog(t)
  await assert.rejects(serve(makeAddon({ name: 'Kitchen radio', lyrics: nothing }), options))

  // The start marks the program as failed, which would count against this test too.
  assert.equal(process.exitCode, 1)
  process.exitCode = undefined
  return log()
}
