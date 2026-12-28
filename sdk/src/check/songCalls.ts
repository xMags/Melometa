import { failed } from './connection.ts'
import { about } from './findings.ts'
import { textOf, isGood, recordsOf } from './json.ts'
import type { Fields } from './json.ts'
import { askJson, describeStatus } from './jsonAnswer.ts'
import type { Run } from './run.ts'

interface SongCall {
  capability: 'radio' | 'lyrics'
  subject: string
  title: string
  nothing: string
}

const MATCH = 'Match'
const PREPARE = 'Prepare'
const SKIPS = 'Skips'
const IMPORT = 'Import'
const NO_SONG = 'no song was seen to try it with. Add --query and the title of a song it has.'
const CANDIDATES_READ = 10
const UNREADABLE_LINK = 'https://example.invalid/no-addon-can-read-this'

const songCalls: SongCall[] = [
  {
    capability: 'radio',
    subject: 'Radio',
    title: 'Songs that go with another',
    nothing: 'It has no songs to go with this one, and says so with 404.',
  },
  {
    capability: 'lyrics',
    subject: 'Lyrics',
    title: 'Lyrics',
    nothing: 'It has no lyrics for this song, and says so with 404.',
  },
]

/** Asks for one song that the addon has not necessarily listed itself, once: matching can be hard work. */
export async function checkMatch(run: Run, query: string | undefined): Promise<void> {
  if (!run.offers('match')) return

  const { findings, found } = run
  const details = detailsOf(found.first('songs'))
  const request = details ?? (query && { title: query })
  if (!request) {
    return findings.skip(MATCH, `Match: ${NO_SONG}`)
  }

  const match = await askJson(run, {
    subject: MATCH,
    title: `The match for "${request.title}"`,
    call: { name: 'match', path: '/v1/match', method: 'POST', body: request },
    schema: 'match',
  })
  if (!match) return

  const candidates = recordsOf(match.candidates).slice(0, CANDIDATES_READ)
  const wanted = request.title.toLowerCase()
  const isThere = candidates.some((candidate) => textOf(candidate, 'title')?.toLowerCase().includes(wanted))
  if (!isThere) {
    findings.warn(
      MATCH,
      `No candidate has "${request.title}" in its title, so the app plays none of the ${candidates.length}.`,
      "Put the song's own name into the title of each candidate, the most likely first.",
    )
  }

  if (!details) found.collect({ songs: candidates })
}

/** Everything else that starts from a song: radio, lyrics, prepare and skips. */
export async function checkSongCalls(run: Run, query: string | undefined): Promise<void> {
  for (const call of songCalls) await checkSongCall(run, call, query)
  await checkPrepare(run)
  await checkSkips(run)
}

export async function checkImport(run: Run): Promise<void> {
  if (!run.offers('import')) return

  const { findings } = run
  const body = { url: UNREADABLE_LINK }
  const answer = await run.ask({ name: 'import', path: '/v1/import', method: 'POST', body })
  if (failed(answer)) return findings.mistake(IMPORT, about('Import from link', answer))

  if (answer.status === 400 || answer.status === 404) {
    return findings.ok(IMPORT, `A link that it can't read is answered with ${answer.status}.`)
  }

  findings.mistake(IMPORT, {
    text: `A link that no addon can read is answered with ${answer.status} instead of 400.`,
    fix: "Look at the link first, and answer 400 when it isn't one of yours.",
  })
}

async function checkSongCall(run: Run, call: SongCall, query: string | undefined): Promise<void> {
  const { capability, subject, title, nothing } = call
  if (!run.offers(capability)) return

  const song = run.found.first('songs')
  const songId = textOf(song, 'id')
  const details = detailsOf(song) ?? (query && { title: query })
  if (!details) {
    return run.findings.skip(subject, `${title}: ${NO_SONG}`)
  }

  await askJson(run, {
    subject,
    title,
    nothing,
    call: {
      name: capability,
      path: `/v1/${capability}`,
      method: 'POST',
      body: { ...(songId && { songId }), ...details },
    },
    schema: capability,
  })
}

async function checkPrepare(run: Run): Promise<void> {
  if (!run.offers('prepare')) return

  const { findings } = run
  const id = run.found.firstId('songs')
  if (!id) return findings.skip(PREPARE, 'Making a song ready: no song was seen to try it with.')

  const path = `/v1/prepare/${encodeURIComponent(id)}`
  const answer = await run.ask({ name: 'prepare', path, method: 'POST' })
  if (!failed(answer) && isGood(answer)) {
    return findings.ok(PREPARE, 'A song can be made ready before it plays.')
  }

  const mistake = failed(answer) ? answer : describeStatus(answer.status, run.place.key !== undefined)
  findings.mistake(PREPARE, about('Making a song ready', mistake))
}

async function checkSkips(run: Run): Promise<void> {
  if (!run.offers('skips')) return

  const id = run.found.firstId('songs')
  if (!id) return run.findings.skip(SKIPS, 'The parts to pass over: no song was seen to try it with.')

  await askJson(run, {
    subject: SKIPS,
    title: 'The parts to pass over',
    nothing: 'It has nothing to pass over in this song, and says so with 404.',
    call: { name: 'skips', path: `/v1/skips/${encodeURIComponent(id)}` },
    schema: 'skips',
  })
}

/** What the app sends about a song: nothing but the details that every service understands. */
function detailsOf(song: Fields | undefined): ({ title: string } & Fields) | undefined {
  const title = textOf(song, 'title')
  if (!song || !title) return undefined

  const { artists, album, durationMs } = song
  return {
    title,
    ...(Array.isArray(artists) && { artists }),
    ...(typeof album === 'string' && { album }),
    ...(typeof durationMs === 'number' && { durationMs }),
  }
}
