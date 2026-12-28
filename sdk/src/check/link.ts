import { failed } from './connection.ts'
import type { Connection } from './connection.ts'
import type { Findings, Mistake } from './findings.ts'
import { isInHomeNetwork } from './homeNetwork.ts'
import { readJson } from './json.ts'
import type { Limits } from './limits.ts'

export interface Place {
  address: string
  key?: string | undefined
}

/** What the checks before the first real call work with. */
export interface Tools {
  connection: Connection
  findings: Findings
  limits: Limits
}

const LINK_ENDING = '/manifest.json'
const KEY_THAT_FITS_A_HEADER = /^[\x21-\x7e]+$/
const SUBJECT = 'Address'

/** Finds the address and the key as the app does, or says why the app would refuse the link. */
export async function findPlace(
  link: string,
  givenKey: string | undefined,
  tools: Tools,
): Promise<Place | undefined> {
  const { findings } = tools
  if (givenKey) findings.hide(givenKey)

  const url = readAddress(link)
  if (!url) return refuse(findings, notAnAddress)

  // Until an addon answers, the last part may be a key that somebody put in the wrong kind of link.
  const typedAddress = addressOf(url)
  findings.hide(lastPart(typedAddress))

  if (url.protocol === 'http:' && !isInHomeNetwork(url.hostname)) return refuse(findings, unprotected)

  const place = await splitLink(url, givenKey, tools)
  if (!place) return refuse(findings, unreadableKey)
  if (place.key && !KEY_THAT_FITS_A_HEADER.test(place.key)) return refuse(findings, unsendableKey)

  if (place.key) findings.hide(place.key)
  findings.ok(SUBJECT, 'The app accepts this address.')
  return place
}

/** The link as it may be shown before anything is known about it. */
export function describeLink(link: string): string {
  const url = readAddress(link)
  if (!url) return 'what you typed'
  return url.pathname.endsWith(LINK_ENDING) ? `${addressOf(url)}${LINK_ENDING}` : addressOf(url)
}

export function lastPart(address: string): string {
  return new URL(address).pathname.split('/').at(-1) ?? ''
}

export function linkOf({ address, key }: Place): string {
  return key ? `${address}/${encodeURIComponent(key)}${LINK_ENDING}` : `${address}${LINK_ENDING}`
}

async function splitLink(url: URL, givenKey: string | undefined, tools: Tools): Promise<Place | undefined> {
  const address = addressOf(url)
  const keyPart = lastPart(address)

  const holdsNoKey = !url.pathname.endsWith(LINK_ENDING) || keyPart === ''
  if (holdsNoKey) return { address, key: givenKey }

  const key = decodeKey(keyPart)
  if (givenKey !== undefined && givenKey !== key) return { address, key: givenKey }
  if (await needsNoKey(address, tools)) return { address }

  return key === undefined ? undefined : { address: address.slice(0, -keyPart.length - 1), key }
}

async function needsNoKey(address: string, { connection, limits }: Tools): Promise<boolean> {
  const answer = await connection.ask(`${address}/manifest`, { limit: limits.manifest })
  if (failed(answer) || answer.status !== 200) return false
  return readJson(answer)?.needsKey === false
}

function readAddress(link: string): URL | undefined {
  if (!/^https?:\/\//i.test(link) || !URL.canParse(link)) return undefined
  return new URL(link)
}

function addressOf(url: URL): string {
  const path = url.pathname.endsWith(LINK_ENDING) ? url.pathname.slice(0, -LINK_ENDING.length) : url.pathname
  return url.origin + path.replace(/\/+$/, '')
}

function decodeKey(part: string): string | undefined {
  try {
    return decodeURIComponent(part)
  } catch {
    return undefined
  }
}

function refuse(findings: Findings, mistake: Mistake): undefined {
  findings.mistake(SUBJECT, mistake)
  findings.skip(SUBJECT, 'Everything else: the app would not get this far.')
}

const notAnAddress: Mistake = {
  text: 'This is not a full address.',
  fix: 'Start it with https://, or with http:// for an addon on this PC or in the home network.',
}

const unprotected: Mistake = {
  text: 'The app refuses http:// addresses outside the home network: anybody on the way could read the key.',
  fix: 'Put the addon behind an https:// address. Many hosts and tunnels give you one for free.',
}

const unreadableKey: Mistake = {
  text: "The key in the link can't be read: a % in it isn't followed by two digits or letters from a to f.",
  fix: 'Percent-encode the key when you put it into the link, for example with encodeURIComponent.',
}

const unsendableKey: Mistake = {
  text: "The key holds spaces, accents or other characters that can't be sent in a header.",
  fix: 'Use only plain letters, digits and signs such as - and _ in keys.',
}
