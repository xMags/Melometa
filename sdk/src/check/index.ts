import { loadSchemas } from '../schemas.ts'
import { checkHome, checkMoods, checkStations } from './browse.ts'
import { Connection } from './connection.ts'
import { checkPages, checkPodcastPage, checkPodcasts, checkSearch } from './find.ts'
import { Findings } from './findings.ts'
import type { Finding, Status } from './findings.ts'
import { checkKey } from './key.ts'
import { protocolLimits } from './limits.ts'
import type { Limits } from './limits.ts'
import { describeLink, findPlace, lastPart } from './link.ts'
import { checkManifest, loadManifest } from './manifest.ts'
import { checkArtwork } from './pictures.ts'
import { Run } from './run.ts'
import { checkImport, checkMatch, checkSongCalls } from './songCalls.ts'
import { checkSounds } from './sounds.ts'

export type { Finding, Status } from './findings.ts'
export type { Limit, Limits } from './limits.ts'

export interface CheckOptions {
  /** The addon's link, or its address when the key is given apart. */
  link: string
  key?: string | undefined
  /** What to search for, and the title to ask for when the addon lists no songs. */
  query?: string | undefined
  signal?: AbortSignal | undefined
  /** Other limits than the protocol's, so that a test need not wait. */
  limits?: Partial<Limits>
  /** How long to listen to a station to see whether it keeps sending. */
  stationListenMs?: number
}

export interface Report {
  /** The link, without the key. */
  link: string
  name?: string
  findings: Finding[]
  /** How many findings there are of each kind. */
  count: Record<Status, number>
  requests: number
}

const STATION_LISTEN_MS = 3000

/** Tests an addon by asking it what the app would ask, one call at a time. */
export async function checkAddon(options: CheckOptions): Promise<Report> {
  const findings = new Findings()
  const connection = new Connection(options.signal)

  const name = await checkEverything(options, findings, connection)

  const list = findings.list()
  return {
    link: findings.clean(describeLink(options.link)),
    ...(name && { name: findings.clean(name) }),
    findings: list,
    count: countStatuses(list),
    requests: connection.requests,
  }
}

/** Runs the checks in an order where each finds something for the next to ask for. Gives the addon's name. */
async function checkEverything(
  options: CheckOptions,
  findings: Findings,
  connection: Connection,
): Promise<string | undefined> {
  const { link, key, query } = options
  const limits = { ...protocolLimits, ...options.limits }
  const tools = { connection, findings, limits }

  const place = await findPlace(link, key, tools)
  if (!place) return undefined

  const manifest = await loadManifest(place, tools)
  if (!manifest) return undefined

  showAddress(findings, place.address, place.key ?? key)
  if (!manifest.needsKey) delete place.key

  const { capabilities } = manifest
  const run = new Run({ place, capabilities, connection, findings, limits, schemas: await loadSchemas() })
  await checkManifest(run, manifest)
  if (await checkKey(run, manifest.needsKey)) await checkCalls(run, query, options.stationListenMs)

  return typeof manifest.fields.name === 'string' ? manifest.fields.name : undefined
}

async function checkCalls(
  run: Run,
  query: string | undefined,
  stationListenMs = STATION_LISTEN_MS,
): Promise<void> {
  await checkHome(run)
  await checkMoods(run)
  await checkStations(run)
  await checkPodcasts(run)
  await checkSearch(run, query)
  await checkPages(run)
  await checkPodcastPage(run)
  await checkMatch(run, query)
  await checkSongCalls(run, query)
  await checkImport(run)
  await checkSounds(run, stationListenMs)
  await checkArtwork(run)
}

/** An addon answered here, so the last part of the address is no key after all. */
function showAddress(findings: Findings, address: string, key: string | undefined): void {
  findings.show(lastPart(address))
  if (key) findings.hide(key)
}

function countStatuses(findings: Finding[]): Record<Status, number> {
  const count = { ok: 0, warning: 0, wrong: 0, 'not checked': 0 }
  for (const { status } of findings) count[status] += 1
  return count
}
