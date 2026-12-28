import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SHORT_HASH_LENGTH = 10

const PICTURE_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
])

export interface Logo {
  /** What the manifest names. */
  address: string

  /** Missing when the picture is somewhere else on the web. */
  file?: LogoFile
}

export interface LogoFile {
  name: string
  type: string
  content: Buffer
}

export function loadLogo(logo: string | URL | undefined): Logo | undefined {
  if (logo === undefined) return undefined

  const place = String(logo)
  if (place.startsWith('https://')) return { address: place }
  if (place.startsWith('http://')) {
    throw new Error('The address of the logo has to start with https://. A file on this computer works too.')
  }

  const file = readLogoFile(place.startsWith('file:') ? fileURLToPath(place) : place)
  return { address: `/${file.name}?v=${shortHash(file.content)}`, file }
}

export function sendLogo(response: ServerResponse, logo: LogoFile): void {
  // An SVG can hold scripts. Opened on its own, it must not run them on the addon's address.
  if (logo.name.endsWith('.svg')) {
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
  }

  response.writeHead(200, { 'Content-Type': logo.type, 'Content-Length': logo.content.length })
  response.end(logo.content)
}

function readLogoFile(path: string): LogoFile {
  const extension = extname(path).toLowerCase()
  const type = PICTURE_TYPES.get(extension)
  if (!type) throw new Error(`The logo ${path} has to be a PNG, JPEG, WebP or SVG picture.`)

  try {
    return { name: `logo${extension}`, type, content: readFileSync(path) }
  } catch (cause) {
    throw new Error(`The logo ${path} can't be read. Check that the file is there.`, { cause })
  }
}

// The app keeps a picture for its address, so a changed picture needs a new one.
function shortHash(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex').slice(0, SHORT_HASH_LENGTH)
}
