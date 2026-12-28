import { open, type FileHandle } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AddonError } from './addonError.ts'
import { sendStream, type StreamOptions } from './sendStream.ts'

const UNKNOWN_TYPE = 'application/octet-stream'

const SOUND_TYPES = new Map([
  ['.mp3', 'audio/mpeg'],
  ['.m4a', 'audio/mp4'],
  ['.mp4', 'audio/mp4'],
  ['.aac', 'audio/aac'],
  ['.flac', 'audio/flac'],
  ['.wav', 'audio/wav'],
  ['.ogg', 'audio/ogg'],
  ['.oga', 'audio/ogg'],
  ['.opus', 'audio/ogg'],
  ['.webm', 'audio/webm'],
])

/** The first and the last byte to send, both included. */
interface ByteRange {
  start: number
  end: number
}

export interface FileOptions extends StreamOptions {
  file: string | URL
  request: IncomingMessage
}

export async function sendFile({ file, ...options }: FileOptions): Promise<void> {
  const path = file instanceof URL ? fileURLToPath(file) : file
  const handle = await openFile(path)

  try {
    await sendOpenFile(handle, path, options)
  } finally {
    await handle.close()
  }
}

async function sendOpenFile(
  handle: FileHandle,
  path: string,
  { request, ...options }: Omit<FileOptions, 'file'>,
): Promise<void> {
  const { response } = options
  const details = await handle.stat()
  if (!details.isFile()) throw fileIsGone()

  const { size } = details
  const changedOn = details.mtime.toUTCString()

  response.setHeader('Accept-Ranges', 'bytes')
  response.setHeader('Last-Modified', changedOn)

  const range = readRange(request, size, changedOn)
  if (range === 'outside') {
    response.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Content-Length': 0 }).end()
    return
  }

  if (range) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  response.writeHead(range ? 206 : 200, {
    'Content-Type': SOUND_TYPES.get(extname(path).toLowerCase()) ?? UNKNOWN_TYPE,
    'Content-Length': range ? range.end - range.start + 1 : size,
  })

  if (request.method === 'HEAD' || size === 0) {
    response.end()
    return
  }

  await sendStream(handle.createReadStream({ ...range, autoClose: false }), options)
}

async function openFile(path: string): Promise<FileHandle> {
  try {
    return await open(path)
  } catch (error) {
    if (isMissing(error)) throw fileIsGone()
    throw error
  }
}

function isMissing(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error)) return false

  return ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(String(error.code))
}

function fileIsGone(): AddonError {
  return new AddonError(404, 'This sound is not there')
}

/** Undefined means the whole file, which is also the right answer to a range that makes no sense. */
function readRange(
  request: IncomingMessage,
  size: number,
  changedOn: string,
): ByteRange | 'outside' | undefined {
  const ifRange = request.headers['if-range']
  if (ifRange !== undefined && ifRange !== changedOn) return undefined

  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '') ?? []
  if (first === undefined || last === undefined) return undefined
  if (first === '' && last === '') return undefined

  if (first === '') return lastBytes(Number(last), size)

  const start = Number(first)
  const end = last === '' ? size - 1 : Number(last)
  if (start >= size) return 'outside'
  if (end < start) return undefined

  return { start, end: Math.min(end, size - 1) }
}

function lastBytes(count: number, size: number): ByteRange | 'outside' {
  if (count === 0 || size === 0) return 'outside'

  return { start: Math.max(size - count, 0), end: size - 1 }
}
