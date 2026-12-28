import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { TestContext } from 'node:test'
import { checkAddon } from '../../src/check/index.ts'
import type { CheckOptions, Finding, Report, Status } from '../../src/check/index.ts'
import { loadSamples } from './sampleFiles.ts'
import { makeMp3, makeMp4, makeWav } from './sounds.ts'

export interface Exchange {
  request: IncomingMessage
  response: ServerResponse
  url: URL
  body: string
}

type Handler = (exchange: Exchange) => void

export interface AddonOptions {
  /** Without one, the addon is open to everybody. */
  key?: string
  manifest?: Record<string, unknown>
  /** Whether a key gets in, for addons that get this wrong. */
  accepts?: (key: string | undefined, path: string) => boolean
  /** Other answers than the perfect ones, by path. */
  answers?: Record<string, Handler>
}

export interface FixtureAddon {
  address: string
  link: string
  calls: string[]
}

export const KEY = 'secret/key+1'

const STATION_FRAME_MS = 10
const samples = await loadSamples()
const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>')
const sounds: Record<string, [string, Buffer]> = {
  '/v1/stream/song-1': ['audio/mpeg', makeMp3(40)],
  '/v1/stream/episode-2': ['audio/mp4', makeMp4()],
  '/v1/download/song-1': ['audio/wav', makeWav(3000)],
}
const samplePaths: Record<string, string> = {
  '/v1/match': 'match',
  '/v1/skips/song-1': 'skips',
  '/v1/search': 'search',
  '/v1/artists/artist-1': 'artist',
  '/v1/albums/album-1': 'album',
  '/v1/albums/album-3': 'album',
  '/v1/playlists/playlist-1': 'playlist',
  '/v1/playlists/playlist-2': 'playlist',
  '/v1/podcasts': 'podcasts',
  '/v1/podcasts/podcast-1': 'podcast',
  '/v1/stations': 'stations',
  '/v1/home': 'home',
  '/v1/moods': 'moods',
  '/v1/moods/chill': 'mood',
  '/v1/radio': 'radio',
  '/v1/lyrics': 'lyrics',
}

/** Starts an addon that does everything right, except for what the options change. */
export async function startAddon(test: TestContext, options: AddonOptions = {}): Promise<FixtureAddon> {
  const calls: string[] = []

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host}`)
    calls.push(`${request.method} ${url.pathname}`)
    answer({ request, response, url, body: await readBody(request) }, options)
  })
  test.after(() => {
    server.close()
    server.closeAllConnections()
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('The fixture has no port')

  const address = `http://127.0.0.1:${bound.port}`
  return { address, link: address + linkPath(options.key), calls }
}

/** Checks a fixture without waiting long for anything. */
export function check(addon: FixtureAddon, options: Partial<CheckOptions> = {}): Promise<Report> {
  return checkAddon({ link: addon.link, stationListenMs: 100, ...options })
}

export function textsOf(report: Report, status: Status): string[] {
  return report.findings.filter((finding: Finding) => finding.status === status).map(({ text }) => text)
}

export function sendJson({ response }: Exchange, value: unknown, status = 200): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(value))
}

export function sendSound({ request, response }: Exchange, type: string, sound: Buffer): void {
  const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '')
  if (!range) {
    response.writeHead(200, { 'Content-Type': type, 'Content-Length': sound.length }).end(sound)
    return
  }

  const start = Number(range[1])
  const end = Math.min(Number(range[2]), sound.length - 1)
  response
    .writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${sound.length}` })
    .end(sound.subarray(start, end + 1))
}

function linkPath(key: string | undefined): string {
  return key ? `/${encodeURIComponent(key)}/manifest.json` : '/manifest.json'
}

function answer(exchange: Exchange, options: AddonOptions): void {
  const path = exchange.url.pathname
  const needsKey = options.key !== undefined
  const manifest = { ...Object(samples.get('manifest')), needsKey, ...options.manifest }
  const isLink = path === linkPath(options.key)

  const own = options.answers?.[path]
  const isOpen = isLink || path === '/logo.svg' || path.startsWith('/pictures/')
  if (isOpen) return own ? own(exchange) : sendOpen(exchange, isLink, manifest)

  const key = readKey(exchange)
  const mayAskWithoutKey = path === '/manifest' && key === undefined
  const accepts = options.accepts ?? ((given) => options.key === undefined || given === options.key)
  if (!mayAskWithoutKey && !accepts(key, path)) return sendJson(exchange, {}, 401)

  if (own) return own(exchange)
  if (path === '/manifest') return sendJson(exchange, manifest)
  answerCall(exchange)
}

function sendOpen(exchange: Exchange, isLink: boolean, manifest: unknown): void {
  if (isLink) return sendJson(exchange, manifest)
  exchange.response.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(picture)
}

function answerCall(exchange: Exchange): void {
  const { request, response, url, body } = exchange
  const path = url.pathname

  if (path === '/v1/import') return sendJson(exchange, {}, 400)
  if (request.method === 'POST' && body === '{}') return sendJson(exchange, {}, 400)
  if (path.startsWith('/v1/prepare/')) return void response.writeHead(204).end()
  if (path === '/v1/stream/station-1') return sendStation(exchange)

  const sound = sounds[path]
  if (sound) return sendSound(exchange, ...sound)

  const sample = samplePaths[path]
  if (!sample) return sendJson(exchange, {}, 404)
  sendJson(exchange, moveToFixture(samples.get(sample), url.origin))
}

function sendStation({ response }: Exchange): void {
  response.writeHead(200, { 'Content-Type': 'audio/mpeg' })

  // Live radio is joined in the middle of a frame.
  response.write(makeMp3(4).subarray(100))
  const timer = setInterval(() => response.write(makeMp3(1)), STATION_FRAME_MS)
  response.on('close', () => clearInterval(timer))
}

/** The samples' pictures come from the fixture itself, so that no test asks the internet. */
function moveToFixture(sample: unknown, address: string): unknown {
  return JSON.parse(JSON.stringify(sample).replaceAll('https://example.com', address))
}

function readKey({ request, url }: Exchange): string | undefined {
  const inHeader = request.headers.authorization?.replace('Bearer ', '')
  return inHeader ?? url.searchParams.get('access_token') ?? undefined
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = ''
  for await (const chunk of request) body += chunk
  return body
}
