import http, { type IncomingMessage, type OutgoingHttpHeaders } from 'node:http'
import https from 'node:https'

import { AddonError } from './addonError.ts'
import type { Log } from './log.ts'
import { sendStream, type StreamOptions } from './sendStream.ts'
import type { SoundFromUrl } from './types.ts'

const CONNECT_TIMEOUT_MS = 20_000
const MOST_REDIRECTS = 10
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const RANGE_NOT_SATISFIABLE = 416

const PASSED_REQUEST_HEADERS = ['range', 'if-range'] as const
const PASSED_ANSWER_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
  'last-modified',
  'etag',
] as const

const WEB_PAGE = /^(text\/html|application\/xhtml)/i
const LIST_OF_FILES = /mpegurl|scpls|dash\+xml/i

export interface RelayOptions extends StreamOptions {
  sound: SoundFromUrl
  request: IncomingMessage
}

/** Fetches the sound and passes it on while it arrives, because the app never follows a redirect itself. */
export async function relaySound({ sound, request, ...options }: RelayOptions): Promise<void> {
  const { response, signal, log } = options
  const source = await openSource(sound, request, signal, log)

  const problem = findProblem(source)
  if (problem) {
    source.destroy()
    throw refuse(log, sound.url, problem)
  }

  response.writeHead(source.statusCode ?? 200, pickHeaders(source, PASSED_ANSWER_HEADERS))

  if (request.method === 'HEAD' || source.statusCode === RANGE_NOT_SATISFIABLE) {
    source.destroy()
    response.end()
    return
  }

  // The app waits for the headers, and a quiet station may take a while to send its first sound.
  response.flushHeaders()
  await sendStream(source, options)
}

async function openSource(
  sound: SoundFromUrl,
  request: IncomingMessage,
  signal: AbortSignal,
  log: Log,
): Promise<IncomingMessage> {
  const headers = {
    'user-agent': 'last-music-addon',
    accept: '*/*',
    ...withLowerCaseNames(sound.headers ?? {}),
    ...pickHeaders(request, PASSED_REQUEST_HEADERS),
    // Compressed sound would no longer fit the length and the ranges that are passed on.
    'accept-encoding': 'identity',
  }

  // Only the wait for the headers is limited. A live station then runs for as long as somebody listens.
  const tooSlow = new AbortController()
  const timer = setTimeout(() => tooSlow.abort(), CONNECT_TIMEOUT_MS)

  try {
    return await followRedirects(String(sound.url), headers, AbortSignal.any([signal, tooSlow.signal]))
  } catch (error) {
    if (signal.aborted) throw error
    if (tooSlow.signal.aborted) throw refuse(log, sound.url, "didn't answer in time")
    throw refuse(log, sound.url, `can't be reached: ${describe(error)}`)
  } finally {
    clearTimeout(timer)
  }
}

async function followRedirects(
  firstAddress: string,
  firstHeaders: OutgoingHttpHeaders,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  let address = parseWebAddress(firstAddress)
  let headers = firstHeaders

  for (let redirects = 0; redirects <= MOST_REDIRECTS; redirects++) {
    const answer = await get(address, headers, signal)
    const { location } = answer.headers
    if (!REDIRECT_STATUSES.has(answer.statusCode ?? 0) || !location) return answer

    answer.destroy()

    const next = parseWebAddress(location, address)
    if (next.origin !== address.origin) headers = withoutSecrets(headers)
    address = next
  }

  throw new Error('it redirects too many times')
}

function get(address: URL, headers: OutgoingHttpHeaders, signal: AbortSignal): Promise<IncomingMessage> {
  const { get: send } = address.protocol === 'https:' ? https : http

  return new Promise((resolve, reject) => {
    // Without an agent each sound has a connection of its own, and leaving the sound closes it.
    send(address, { headers, signal, agent: false }, resolve).on('error', reject)
  })
}

function parseWebAddress(text: string, base?: URL): URL {
  const address = URL.parse(text, base)

  if (!address || !['http:', 'https:'].includes(address.protocol)) {
    throw new Error('only addresses with http:// or https:// work')
  }
  return address
}

function findProblem(source: IncomingMessage): string | undefined {
  const status = source.statusCode ?? 0
  if (status === RANGE_NOT_SATISFIABLE) return undefined
  if (status !== 200 && status !== 206) return `answered with the error ${status}`

  const { 'content-type': type = '', 'content-encoding': encoding = 'identity' } = source.headers
  if (WEB_PAGE.test(type)) return 'answered with a web page, not with sound'
  if (LIST_OF_FILES.test(type)) return 'answered with a list of files, not with sound'

  if (encoding !== 'identity') return `answered with sound packed as ${encoding}, which can't be played`

  return undefined
}

function refuse(log: Log, url: string | URL, problem: string): AddonError {
  log(`${withoutQuery(url)} ${problem}`)
  return new AddonError(502, 'The source of this sound does not work')
}

// What comes after the question mark is often a key, and logs get shared.
function withoutQuery(url: string | URL): string {
  const address = URL.parse(url)
  return address ? `${address.protocol}//${address.host}${address.pathname}` : JSON.stringify(url)
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error)

  // An address with several servers fails with one error for each, and an empty message above them.
  if (error instanceof AggregateError) return error.errors.map(describe).join(', ')
  return error.message
}

function pickHeaders(message: IncomingMessage, names: readonly string[]): OutgoingHttpHeaders {
  const present = names.filter((name) => message.headers[name] !== undefined)
  return Object.fromEntries(present.map((name) => [name, message.headers[name]]))
}

function withLowerCaseNames(headers: Record<string, string>): OutgoingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]))
}

// Another host must not get a key meant for the first one. The rest, such as a referer, may be needed.
function withoutSecrets(headers: OutgoingHttpHeaders): OutgoingHttpHeaders {
  const { authorization, cookie, ...others } = headers
  return others
}
