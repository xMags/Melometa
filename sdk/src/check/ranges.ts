import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import type { Mistake } from './findings.ts'
import type { Run } from './run.ts'

interface ContentRange {
  start: number
  end: number
  total?: number
}

interface RangeCheck {
  start: number
  /** What the sound holds there, as far as it was read before. */
  known: Uint8Array
  /** The size of the whole sound, when it is known. */
  total: number | undefined
}

const RANGE_SIZE = 1024
const CONTENT_RANGE = /^bytes (\d+)-(\d+)\/(\d+|\*)$/

/** Asks for the first bytes again, and then for some from the middle, as skipping through a song does. */
export async function checkRanges(run: Run, id: string, start: Answer): Promise<Mistake | undefined> {
  const total = readLength(start)
  const first = await checkRange(run, id, { start: 0, known: start.bytes, total })
  if ('fix' in first) return first

  const size = first.total ?? total
  if (size === undefined || size <= RANGE_SIZE) return undefined

  const middle = Math.floor(size / 2)
  const known = start.bytes.subarray(middle)
  const second = await checkRange(run, id, { start: middle, known, total: size })
  return 'fix' in second ? second : undefined
}

async function checkRange(run: Run, id: string, check: RangeCheck): Promise<ContentRange | Mistake> {
  const lastByte = check.start + RANGE_SIZE - 1
  const range = `bytes=${check.start}-${lastByte}`
  const part = { maxBytes: RANGE_SIZE + 1, readForMs: 5000 }

  const answer = await run.askSound({ name: 'stream', id, range, part })
  if (failed(answer)) return { ...answer, text: `asked for a part (Range: ${range}), ${answer.text}` }
  if (answer.status !== 206) return describeNoRange(answer.status, range)

  const sent = readContentRange(answer)
  const end = Math.min(lastByte, (sent?.total ?? check.total ?? Infinity) - 1)
  if (!sent || sent.start !== check.start || sent.end !== end) return describeWrongRange(answer, range, end)

  const length = end - check.start + 1
  const isRightLength = answer.bytes.length === length
  return isRightLength && holdsSameBytes(answer.bytes, check.known) ? sent : describeWrongBytes(range, length)
}

function readLength(answer: Answer): number | undefined {
  const length = Number(answer.headers.get('content-length') ?? NaN)
  return Number.isInteger(length) ? length : undefined
}

function readContentRange(answer: Answer): ContentRange | undefined {
  const parts = CONTENT_RANGE.exec(answer.headers.get('content-range') ?? '')
  if (!parts) return undefined

  const [, start, end, total] = parts
  return { start: Number(start), end: Number(end), ...(total !== '*' && { total: Number(total) }) }
}

function holdsSameBytes(sent: Uint8Array, known: Uint8Array): boolean {
  const length = Math.min(sent.length, known.length)
  return Buffer.from(sent.subarray(0, length)).equals(known.subarray(0, length))
}

function describeNoRange(status: number, range: string): Mistake {
  return {
    text: `asked for a part (Range: ${range}), it answers ${status} instead of 206`,
    fix: 'Send 206 with only those bytes and a Content-Range. Without it, nobody can skip through the song.',
  }
}

function describeWrongRange(answer: Answer, range: string, end: number): Mistake {
  const start = /\d+/.exec(range)?.[0]
  const sent = answer.headers.get('content-range')

  return {
    text: `asked for a part (Range: ${range}), its Content-Range is ${sent ? `"${sent}"` : 'missing'}`,
    fix: `Send "Content-Range: bytes ${start}-${end}/" followed by the size of the whole file.`,
  }
}

function describeWrongBytes(range: string, length: number): Mistake {
  return {
    text: `asked for a part (Range: ${range}), it sends other bytes than those`,
    fix: `Send exactly the ${length} bytes from that place in the file, the same ones every time.`,
  }
}
