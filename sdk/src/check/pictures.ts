import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import { about } from './findings.ts'
import type { Mistake } from './findings.ts'
import type { Picture } from './found.ts'
import { contentType, isGood } from './json.ts'
import type { Run } from './run.ts'

const LOGO_SUBJECT = 'Logo'
const ARTWORK_SUBJECT = 'Artwork'
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const MOST_ARTWORK_OPENED = 3
const START_OF_PICTURE = { maxBytes: 1024, readForMs: 2000 }

export async function checkLogo(run: Run, logo: string | undefined): Promise<void> {
  const { findings, place } = run
  if (!logo) return findings.skip(LOGO_SUBJECT, 'The addon has no logo. The app draws one for it.')

  // A logo written in any other way is already named with the manifest.
  const isPath = logo.startsWith('/') && !logo.startsWith('//')
  if (!isPath && !logo.startsWith('https://')) return

  const answer = await run.open('picture', isPath ? place.address + logo : logo, START_OF_PICTURE)
  const mistake = findPictureMistake(answer, 'The logo') ?? findLogoTypeMistake(answer)
  if (mistake) return findings.mistake(LOGO_SUBJECT, mistake)

  findings.ok(LOGO_SUBJECT, 'The logo opens without the key.')
}

/** Checks where all the artwork is, and opens a few pictures. */
export async function checkArtwork(run: Run): Promise<void> {
  const { findings, found } = run
  const pictures = found.pictures()
  if (pictures.length === 0) return findings.skip(ARTWORK_SUBJECT, 'No entry that was seen has artwork.')

  const withKey = pictures.filter(({ address }) => findings.holdsHidden(address))
  if (withKey.length > 0) findings.mistake(ARTWORK_SUBJECT, describeKeyInAddress(withKey))

  const misplaced = pictures.filter(({ address }) => !isWellPlaced(address, run.place.address))
  if (misplaced.length > 0) findings.mistake(ARTWORK_SUBJECT, describeMisplaced(misplaced))

  const usable = pictures.filter((picture) => !withKey.includes(picture) && !misplaced.includes(picture))
  await openSome(run, usable)
}

async function openSome(run: Run, pictures: Picture[]): Promise<void> {
  const chosen = chooseVaried(pictures)
  let opened = 0

  for (const { title, address } of chosen) {
    const answer = await run.open('picture', address, START_OF_PICTURE)
    const mistake = findPictureMistake(answer, `The artwork of "${title}"`)
    if (mistake) run.findings.mistake(ARTWORK_SUBJECT, mistake)
    else opened += 1
  }

  if (opened === 0) return
  const whatOpens = opened === 1 ? 'A picture opens' : `${opened} pictures open`
  run.findings.ok(ARTWORK_SUBJECT, `${whatOpens} without the key.`)
}

/** Takes one of each kind before a second one, because each kind often has its own way to a picture. */
function chooseVaried(pictures: Picture[]): Picture[] {
  const isFirst = (picture: Picture, sameAs: (other: Picture) => boolean) => pictures.find(sameAs) === picture

  const different = pictures.filter((picture) =>
    isFirst(picture, (other) => other.address === picture.address),
  )
  const firstOfKind = different.filter((picture) => isFirst(picture, (other) => other.kind === picture.kind))
  const others = different.filter((picture) => !firstOfKind.includes(picture))
  return [...firstOfKind, ...others].slice(0, MOST_ARTWORK_OPENED)
}

function isWellPlaced(address: string, addonAddress: string): boolean {
  if (!/^https?:\/\//i.test(address) || !URL.canParse(address)) return false

  const { protocol, host } = new URL(address)
  return protocol === 'https:' || host === new URL(addonAddress).host
}

function findPictureMistake(answer: Answer | Mistake, title: string): Mistake | undefined {
  if (failed(answer)) return about(title, answer)

  if (!isGood(answer)) {
    return {
      text: `${title} doesn't open without the key: the answer is ${answer.status}.`,
      fix: 'Serve pictures without asking for a key, and check that the address is right.',
    }
  }

  const type = contentType(answer)
  if (type.startsWith('image/')) return undefined

  return {
    text: `${title} isn't sent as a picture, but ${type ? `as "${type}"` : 'without a Content-Type'}.`,
    fix: 'Send the picture with the Content-Type that fits it, such as image/png.',
  }
}

function findLogoTypeMistake(answer: Answer | Mistake): Mistake | undefined {
  if (failed(answer) || LOGO_TYPES.includes(contentType(answer))) return undefined

  return {
    text: `The logo is "${contentType(answer)}", which the app doesn't take.`,
    fix: 'Use a square PNG, JPEG, WebP or SVG picture of at least 256 by 256 pixels.',
  }
}

function describeKeyInAddress(pictures: Picture[]): Mistake {
  return {
    text: `The artwork address of ${describeFirst(pictures)} has the key in it.`,
    fix: 'Serve artwork without a key, because the app stores these addresses.',
  }
}

function describeMisplaced(pictures: Picture[]): Mistake {
  return {
    text: `The artwork of ${describeFirst(pictures)} is neither at https:// nor on the addon's own host.`,
    fix: 'Give full https:// addresses, or pass the pictures on through the addon.',
  }
}

function describeFirst([first, ...others]: Picture[]): string {
  const more = others.length > 0 ? ` (and ${others.length} more like it)` : ''
  return `"${first?.title ?? ''}"${more}`
}
