import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import { about } from './findings.ts'
import type { Mistake } from './findings.ts'
import { contentType, isGood } from './json.ts'
import { describeStatus } from './jsonAnswer.ts'
import { checkRanges } from './ranges.ts'
import type { Run, SoundCall } from './run.ts'
import { detectSound, isFragmentedMp4 } from './soundFormat.ts'

interface Sound {
  title: string
  id: string
}

const SUBJECT = 'Playing'
const KB = 1024
const UNKNOWN_ID = 'an-id-from-the-checker'

// Together with the two ranges of 1 KB each, a sound never costs more than 256 KB.
const FIRST_PART = { maxBytes: 254 * KB, readForMs: 5000 }
const DOWNLOAD_PART = { maxBytes: 16 * KB, readForMs: 5000 }
const STATUS_ONLY = { maxBytes: 1, readForMs: 1 }
const STATION_MAX_BYTES = 256 * KB
const STATION_FORMATS = ['MP3', 'AAC']

/** Plays the start of one song, one episode and one station, whichever were seen. */
export async function checkSounds(run: Run, stationListenMs: number): Promise<void> {
  if (run.offers('stream')) {
    await checkRecording(run, 'song', run.found.firstId('songs'))
    if (run.offers('podcasts')) await checkRecording(run, 'episode', run.found.firstId('episodes'))
    if (run.offers('stations')) await checkStation(run, stationListenMs)
    await checkUnknownId(run)
  }

  await checkDownload(run)
}

async function checkRecording(run: Run, kind: string, id: string | undefined): Promise<void> {
  if (!id) return run.findings.skip(SUBJECT, `The ${kind}: none was seen that could be played.`)

  const sound = { title: `The ${kind}`, id }
  const start = await openSound(run, sound, { name: 'stream', id, part: FIRST_PART })
  if (!start) return

  run.findings.ok(SUBJECT, `${sound.title} plays, as ${detectSound(start.bytes)}.`)
  const mistake = await checkRanges(run, id, start)
  if (mistake) return run.findings.mistake(SUBJECT, about(sound.title, mistake))

  run.findings.ok(SUBJECT, `${sound.title} can be skipped through.`)
}

async function checkStation(run: Run, readForMs: number): Promise<void> {
  const { findings } = run
  const id = run.found.firstId('stations')
  if (!id) return findings.skip(SUBJECT, 'The station: none was seen that could be played.')

  const part = { maxBytes: STATION_MAX_BYTES, readForMs }
  const start = await openSound(run, { title: 'The station', id }, { name: 'stream', id, part })
  if (!start) return

  const mistake = findStationMistake(start)
  if (mistake) return findings.mistake(SUBJECT, mistake)
  findings.ok(SUBJECT, `The station plays, as ${detectSound(start.bytes)}, and keeps sending.`)
}

async function checkUnknownId(run: Run): Promise<void> {
  const answer = await run.askSound({ name: 'stream', id: UNKNOWN_ID, part: STATUS_ONLY })
  if (!failed(answer) && answer.status === 404) {
    return run.findings.ok(SUBJECT, "An id that doesn't exist is answered with 404.")
  }

  const what = failed(answer) ? answer.text : `it answers ${answer.status}`
  run.findings.warn(
    SUBJECT,
    `An id that doesn't exist isn't answered with 404: ${what}.`,
    'Answer 404 when there is no sound with that id, so that the app knows it is gone.',
  )
}

async function checkDownload(run: Run): Promise<void> {
  if (!run.offers('download')) return

  const id = run.found.firstId('songs')
  if (!id) return run.findings.skip(SUBJECT, 'Keeping a song for Offline: no song was seen.')

  const sound = { title: 'The song to keep for Offline', id }
  const start = await openSound(run, sound, { name: 'download', id, part: DOWNLOAD_PART })
  if (start) run.findings.ok(SUBJECT, `${sound.title} arrives, as ${detectSound(start.bytes)}.`)
}

/** Gives the start of a sound that the app can play, or names what is wrong with it. */
async function openSound(run: Run, { title }: Sound, call: SoundCall): Promise<Answer | undefined> {
  const answer = await run.askSound(call)
  const mistake = failed(answer) ? answer : findSoundMistake(answer, run.place.key !== undefined)
  if (!mistake && !failed(answer)) return answer

  if (mistake) run.findings.mistake(SUBJECT, about(title, mistake))
  return undefined
}

function findSoundMistake(answer: Answer, sentKey: boolean): Mistake | undefined {
  if (!isGood(answer)) return describeStatus(answer.status, sentKey)

  const type = contentType(answer)
  if (type.includes('mpegurl') || type.includes('dash+xml')) return playlistInsteadOfSound
  if (!isSoundType(type)) return describeWrongType(type)
  if (answer.bytes.length === 0) return noBytes

  const format = detectSound(answer.bytes)
  if (!format) return unknownSound
  return format === 'MP4' && isFragmentedMp4(answer.bytes) ? fragmented : undefined
}

function isSoundType(type: string): boolean {
  return type.startsWith('audio/') || ['video/mp4', 'video/webm', 'application/ogg'].includes(type)
}

function findStationMistake(start: Answer): Mistake | undefined {
  const format = detectSound(start.bytes) ?? ''

  if (!STATION_FORMATS.includes(format)) {
    return {
      text: `The station is sent as ${format}, but live radio has to be MP3 or AAC.`,
      fix: 'Pass on the MP3 or AAC stream of the station, or convert it.',
    }
  }

  if (start.headers.has('content-length')) {
    return {
      text: 'The station is sent with a Content-Length, as if it had an end.',
      fix: 'Leave that header out for live radio.',
    }
  }

  if (!start.ended) return undefined
  return {
    text: `The station stopped after ${start.bytes.length} bytes.`,
    fix: 'Keep the answer open and go on sending as long as the app listens.',
  }
}

function describeWrongType(type: string): Mistake {
  return {
    text: type ? `it is sent as "${type}", which isn't sound` : 'it is sent without a Content-Type',
    fix: 'Send the sound itself, labelled for example audio/mpeg or audio/mp4, and 404 when there is none.',
  }
}

const playlistInsteadOfSound: Mistake = {
  text: 'it is a list of addresses (HLS or DASH) instead of the sound itself',
  fix: 'Fetch the parts in the addon and send them on as one MP3 or AAC stream.',
}

const noBytes: Mistake = {
  text: 'the answer is empty',
  fix: 'Send the sound, or answer 404 when there is none.',
}

const unknownSound: Mistake = {
  text: "its first bytes aren't those of MP3, AAC, MP4, FLAC, Ogg, WebM or WAV",
  fix: 'Open the address in a browser to see what is sent. It may be an error page or a damaged file.',
}

const fragmented: Mistake = {
  text: 'the MP4 is fragmented (cut into parts with an index each), and Windows ends those at once',
  fix: 'Write it as one piece with a single index. With ffmpeg, that is "-movflags +faststart".',
}
