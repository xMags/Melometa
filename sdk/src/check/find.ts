import { Found, titleOf } from './found.ts'
import type { Kind } from './found.ts'
import { textOf } from './json.ts'
import { askJson } from './jsonAnswer.ts'
import type { Run } from './run.ts'

interface Page {
  kind: Kind
  title: string
  path: string
  schema: string
  /** Where a song names such a page, for addons that list only songs. */
  songField?: string
}

const SEARCH = 'Search'
const PAGES = 'Pages'
const PODCASTS = 'Podcasts'
const SHORTEST_GOOD_WORD = 4

const pages: Page[] = [
  { kind: 'artists', title: 'artist page', path: '/v1/artists', schema: 'artist', songField: 'artistId' },
  { kind: 'albums', title: 'album page', path: '/v1/albums', schema: 'album', songField: 'albumId' },
  { kind: 'playlists', title: 'playlist page', path: '/v1/playlists', schema: 'playlist' },
]

const podcastPage: Page = {
  kind: 'podcasts',
  title: 'podcast page',
  path: '/v1/podcasts',
  schema: 'podcast',
}

/** Searches once: an addon may ask other services for every search. */
export async function checkSearch(run: Run, query: string | undefined): Promise<void> {
  if (!run.offers('search')) return

  const words = query ?? chooseWord(run.found)
  if (!words) {
    const reason = 'there is nothing to try it with. Add --query and something it can find.'
    return run.findings.skip(SEARCH, `Search: ${reason}`)
  }

  const result = await askJson(run, {
    subject: SEARCH,
    title: `The search for "${words}"`,
    call: { name: 'search', path: '/v1/search', parameters: { q: words } },
    schema: 'search',
  })
  if (!result) return

  const own = new Found()
  own.collect(result)
  if (own.isEmpty()) {
    run.findings.warn(
      SEARCH,
      `Nothing was found for "${words}".`,
      'Try again with --query and something it can find.',
    )
  }

  run.found.collectFirst(result)
}

export async function checkPodcasts(run: Run): Promise<void> {
  if (!run.offers('podcasts')) return

  run.found.collect(
    await askJson(run, {
      subject: PODCASTS,
      title: 'The list of podcasts',
      call: { name: 'podcasts', path: '/v1/podcasts' },
      schema: 'podcasts',
    }),
  )
}

export async function checkPodcastPage(run: Run): Promise<void> {
  if (!run.offers('podcasts')) return

  await checkPage(run, PODCASTS, podcastPage)
}

export async function checkPages(run: Run): Promise<void> {
  if (!run.offers('pages')) return
  for (const page of pages) await checkPage(run, PAGES, page)
}

async function checkPage(run: Run, subject: string, page: Page): Promise<void> {
  const { kind, title, path, schema, songField } = page
  const id = run.found.firstId(kind) ?? (songField && textOf(run.found.first('songs'), songField))
  if (!id) return run.findings.skip(subject, `The ${title}: none of the ${kind} it needs was seen.`)

  run.found.collect(
    await askJson(run, {
      subject,
      title: `The ${title}`,
      call: { name: kind === 'podcasts' ? 'podcasts' : 'page', path: `${path}/${encodeURIComponent(id)}` },
      schema,
    }),
  )
}

/** A word that the addon itself listed, so that the search has something to find. */
function chooseWord(found: Found): string | undefined {
  const kinds: Kind[] = ['songs', 'artists', 'albums', 'playlists', 'podcasts']
  const title = kinds.map((kind) => titleOf(found.first(kind))).find(Boolean)
  return title?.split(/\s+/).find((word) => word.length >= SHORTEST_GOOD_WORD) ?? title
}
