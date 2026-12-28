import type { IncomingMessage, ServerResponse } from 'node:http'

import { AddonError } from './addonError.ts'
import { findCall, type Outcome } from './calls.ts'
import { checkAddon } from './checkAddon.ts'
import { closeDefinition } from './createAddon.ts'
import { sendFile } from './file.ts'
import { createKeyCheck, readKey } from './keys.ts'
import { createLog, type Log } from './log.ts'
import { loadLogo, sendLogo, type LogoFile } from './logo.ts'
import { buildManifest, type Manifest } from './manifest.ts'
import { relaySound } from './relay.ts'
import type { Addon, AddonDefinition, HandlerOptions, KeyCheck, Sound } from './types.ts'

const LONGEST_ID = 200

interface Site {
  addon: AddonDefinition
  manifest: Manifest
  logo: LogoFile | undefined

  /** Undefined when the addon works without keys. */
  acceptsKey: KeyCheck | undefined
  log: Log
}

interface Exchange {
  request: IncomingMessage
  response: ServerResponse

  /** The parts of the path, decoded. Undefined in place of one that is encoded wrongly. */
  segments: (string | undefined)[]
  query: URLSearchParams

  /** The key that came with the request, not checked yet. */
  sentKey: string | undefined

  /** Fires when the caller leaves. */
  signal: AbortSignal
}

/** Answers for an addon inside a `node:http` server of your own. `serve` brings the server along. */
export function addonHandler(
  addon: Addon,
  options: HandlerOptions = {},
): (request: IncomingMessage, response: ServerResponse) => void {
  const definition = closeDefinition(addon)
  checkAddon(definition)

  const acceptsKey = createKeyCheck(options)
  const logo = loadLogo(definition.logo)
  const manifest = buildManifest(definition, acceptsKey !== undefined, logo?.address)
  const log = createLog(definition.name)
  const site: Site = { addon: definition, manifest, logo: logo?.file, acceptsKey, log }

  return (request, response) => void answer(site, request, response)
}

async function answer(site: Site, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const exchange = readExchange(request, response)
  response.setHeader('X-Content-Type-Options', 'nosniff')

  try {
    await route(site, exchange)
  } catch (error) {
    answerError(site, exchange, error)
  }
}

function readExchange(request: IncomingMessage, response: ServerResponse): Exchange {
  const [path = '', ...queryParts] = (request.url ?? '/').split('?')
  const query = new URLSearchParams(queryParts.join('?'))

  return {
    request,
    response,
    segments: path.split('/').slice(1).map(decodeSegment),
    query,
    sentKey: readKey(request, query),
    signal: signalWhenCallerLeaves(response),
  }
}

async function route(site: Site, exchange: Exchange): Promise<void> {
  const { segments, sentKey, response } = exchange
  const [first, second] = segments

  if (first === 'v1') return answerCall(site, exchange)
  if (segments.includes(undefined)) throw badAddress()

  if (segments.length === 2 && second === 'manifest.json' && site.acceptsKey) {
    return answerManifest(site, exchange, first)
  }

  if (segments.length !== 1) throw nothingHere()
  if (first === 'manifest' || first === 'manifest.json') return answerManifest(site, exchange, sentKey)

  if (site.logo && first === site.logo.name) {
    checkMethod(exchange, 'GET')
    return sendLogo(response, site.logo)
  }

  throw nothingHere()
}

async function answerManifest(site: Site, exchange: Exchange, key: string | undefined): Promise<void> {
  checkMethod(exchange, 'GET')

  // The app asks before anybody typed a key, so only a wrong one is refused here.
  if (key !== undefined) await checkKey(site, key)

  sendJson(exchange.response, 200, site.manifest)
}

async function answerCall(site: Site, exchange: Exchange): Promise<void> {
  const { request, segments, query, sentKey, signal } = exchange
  const key = await checkKey(site, sentKey)

  const [, group, id, ...rest] = segments
  if (segments.includes(undefined)) throw badAddress()
  if (rest.length > 0 || id === '') throw nothingHere()

  const call = findCall(group, id !== undefined)
  if (!call || !site.addon[call.uses]) throw nothingHere()

  checkMethod(exchange, call.method)
  if (id !== undefined && [...id].length > LONGEST_ID) throw new AddonError(400, 'The id is too long')

  const input = { request, id: id ?? '', query, caller: { key, signal }, log: site.log }
  await sendOutcome(site, exchange, await call.run(site.addon, input))
}

/** Gives back the key that was used, which is none when the addon works without keys. */
async function checkKey(site: Site, key: string | undefined): Promise<string | undefined> {
  if (!site.acceptsKey) return undefined

  if (key === undefined || !(await site.acceptsKey(key))) {
    throw new AddonError(401, 'The key is missing or wrong')
  }
  return key
}

function checkMethod({ request, response }: Exchange, method: 'GET' | 'POST'): void {
  const allowed = method === 'GET' ? ['GET', 'HEAD'] : ['POST']
  if (allowed.includes(request.method ?? '')) return

  response.setHeader('Allow', allowed.join(', '))
  throw new AddonError(405, `This address takes ${method}`)
}

async function sendOutcome(site: Site, exchange: Exchange, outcome: Outcome): Promise<void> {
  const { response } = exchange

  switch (outcome.kind) {
    case 'json':
      return sendJson(response, 200, outcome.value)
    case 'sound':
      return sendSound(site, exchange, outcome.sound)
    case 'accepted':
      response.writeHead(204).end()
      return
    case 'none':
      throw nothingHere()
  }
}

async function sendSound({ log }: Site, exchange: Exchange, sound: Sound): Promise<void> {
  const { request, response, signal } = exchange

  if ('file' in sound) return sendFile({ file: sound.file, request, response, signal, log })
  return relaySound({ sound, request, response, signal, log })
}

function sendJson(response: ServerResponse, status: number, value: object): void {
  const body = Buffer.from(JSON.stringify(value))

  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
  })
  response.end(body)
}

function answerError({ log }: Site, exchange: Exchange, error: unknown): void {
  const { response, signal } = exchange
  if (signal.aborted) return

  // Too late for a status. Cutting the answer off is what tells the caller that it isn't complete.
  if (response.headersSent) {
    response.destroy()
    return
  }

  if (error instanceof AddonError) {
    sendJson(response, error.status, { error: error.message })
    return
  }

  log(`${describeCall(exchange)} failed`, error)
  sendJson(response, 500, { error: 'Something went wrong in the addon' })
}

// The path of a link holds a key, which has no place in a log. The query can hold one too.
function describeCall({ request, segments }: Exchange): string {
  const path = segments[0] === 'v1' ? request.url?.split('?')[0] : 'the manifest'
  return `${request.method} ${path}`
}

function signalWhenCallerLeaves(response: ServerResponse): AbortSignal {
  const leaving = new AbortController()

  response.once('close', () => {
    if (!response.writableFinished) leaving.abort()
  })
  return leaving.signal
}

function decodeSegment(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

function badAddress(): AddonError {
  return new AddonError(400, 'The address is encoded wrongly')
}

function nothingHere(): AddonError {
  return new AddonError(404, 'There is nothing here')
}
