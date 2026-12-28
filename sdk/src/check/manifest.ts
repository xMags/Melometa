import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import { about } from './findings.ts'
import type { Findings, Mistake } from './findings.ts'
import { isGood, readJson, textOf } from './json.ts'
import type { Fields } from './json.ts'
import { describeStatus, findMistakes } from './jsonAnswer.ts'
import { linkOf } from './link.ts'
import type { Place, Tools } from './link.ts'
import { checkLogo } from './pictures.ts'
import type { Run } from './run.ts'

const SUBJECT = 'Manifest'
const KNOWN_CAPABILITIES = [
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
]
const neededCapabilities: Record<string, string> = {
  match: 'stream',
  prepare: 'stream',
  download: 'stream',
  skips: 'stream',
  podcasts: 'stream',
  stations: 'stream',
  moods: 'pages',
}

export interface Manifest {
  answer: Answer
  fields: Fields
  capabilities: string[]
  needsKey: boolean
}

/** Asks for the manifest as the app does first. Without one there is nothing else to check. */
export async function loadManifest(place: Place, tools: Tools): Promise<Manifest | undefined> {
  const { findings, connection, limits } = tools
  const address = `${place.address}/manifest`

  const open = await connection.ask(address, { limit: limits.manifest })
  if (failed(open)) return stop(findings, about('The manifest', open))

  const answersWithoutKey = isGood(open)
  if (!answersWithoutKey) findings.mistake(SUBJECT, describeClosedManifest(open.status))
  if (!answersWithoutKey && !place.key) return stop(findings)

  const needsKey = readJson(open)?.needsKey !== false
  const headers = { Authorization: `Bearer ${place.key}` }
  const own =
    place.key && needsKey ? await connection.ask(address, { limit: limits.manifest, headers }) : open
  if (failed(own)) return stop(findings, about('The manifest', own))
  if (own.status === 401) return stop(findings, refusedKey)
  if (!isGood(own)) return stop(findings, about('The manifest', describeStatus(own.status, true)))

  const fields = readJson(own)
  const capabilities = fields?.capabilities
  if (!fields || !Array.isArray(capabilities)) return stop(findings, noManifest)

  if (answersWithoutKey) findings.ok(SUBJECT, 'The manifest opens without a key.')
  const names = capabilities.filter((name) => typeof name === 'string')
  return { answer: own, fields, needsKey, capabilities: names }
}

export async function checkManifest(run: Run, manifest: Manifest): Promise<void> {
  checkAnswer(run, manifest.answer)
  checkCapabilities(run, manifest.capabilities)
  await checkLink(run)
  await checkLogo(run, textOf(manifest.fields, 'logo'))
}

function checkAnswer(run: Run, answer: Answer): void {
  const mistakes = findMistakes(run, answer, 'manifest')
  for (const mistake of mistakes) run.findings.mistake(SUBJECT, about('The manifest', mistake))
  if (mistakes.length === 0) run.findings.ok(SUBJECT, 'It says everything the app needs to know.')
}

/** The link itself should answer too, for people who open it and for other programs. */
async function checkLink(run: Run): Promise<void> {
  const { findings, place } = run
  const link = await run.open('manifest', linkOf(place))
  const linkAnswers = !failed(link) && isGood(link) && Array.isArray(readJson(link)?.capabilities)
  if (linkAnswers) return findings.ok(SUBJECT, 'The link itself shows the manifest too.')

  findings.warn(
    SUBJECT,
    "The link itself doesn't show the manifest. People open it to see whether the addon runs.",
    `Answer ${linkOf(place)} with the same as /manifest.`,
  )
}

function checkCapabilities({ findings }: Run, capabilities: string[]): void {
  const lonely = capabilities.filter((name) => {
    const needed = neededCapabilities[name]
    return needed !== undefined && !capabilities.includes(needed)
  })

  for (const name of lonely) findings.mistake(SUBJECT, describeLonely(name, neededCapabilities[name] ?? ''))
  if (lonely.length === 0) findings.ok(SUBJECT, `It offers ${capabilities.join(', ') || 'nothing yet'}.`)

  const unknown = capabilities.filter((name) => !KNOWN_CAPABILITIES.includes(name))
  if (unknown.length === 0) return

  findings.warn(
    SUBJECT,
    `"capabilities" has names that version 1 doesn't know, and the app ignores them: ${unknown.join(', ')}.`,
    'Check the spelling, or leave them out.',
  )
}

function describeLonely(name: string, needed: string): Mistake {
  const consequence =
    needed === 'stream'
      ? `The app takes "${name}" as not there`
      : "The playlists behind its tiles can't be opened"
  return {
    text: `"${name}" is in "capabilities", but "${needed}" isn't. ${consequence}.`,
    fix: `Offer "${needed}" as well, or take "${name}" out.`,
  }
}

function describeClosedManifest(status: number): Mistake {
  return {
    text: `/manifest answers ${status} without a key, but the app asks for it before anybody typed one.`,
    fix: 'Answer /manifest without a key too. Check the address if the addon does that already.',
  }
}

function stop(findings: Findings, mistake?: Mistake): undefined {
  if (mistake) findings.mistake(SUBJECT, mistake)
  findings.skip(SUBJECT, "Everything else: without a manifest the app doesn't know what to ask for.")
}

const refusedKey: Mistake = {
  text: 'The addon answers 401: it says that this key is wrong.',
  fix: 'Copy the whole link again, or check the key you gave with --key.',
}

const noManifest: Mistake = {
  text: 'What answers at /manifest is no manifest: there is no list of "capabilities" in it.',
  fix: 'Check the address. If it is right, answer with "name", "contract" and "capabilities" as JSON.',
}
