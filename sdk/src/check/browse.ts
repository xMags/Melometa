import { titleOf } from './found.ts'
import { recordsOf, textOf } from './json.ts'
import type { Fields } from './json.ts'
import { askJson } from './jsonAnswer.ts'
import type { Run } from './run.ts'

const HOME = 'Home'
const MOODS = 'Moods'
const STATIONS = 'Live radio'
const MOST_ROWS = 20
const MOST_OWN_ROWS = 6
const ROW_LISTS = ['songs', 'albums', 'artists', 'playlists', 'countries']
const ANY_COUNTRY = 'us'

export async function checkHome(run: Run): Promise<void> {
  if (!run.offers('home')) return

  const home = await askJson(run, {
    subject: HOME,
    title: 'Home',
    call: { name: 'home', path: '/v1/home' },
    schema: 'home',
  })
  if (!home) return

  run.found.collect(home)
  checkRows(run, recordsOf(home.rows))
}

export async function checkMoods(run: Run): Promise<void> {
  if (!run.offers('moods')) return

  const moods = await askJson(run, {
    subject: MOODS,
    title: 'The list of moods',
    call: { name: 'moods', path: '/v1/moods' },
    schema: 'moods',
  })
  if (!moods) return

  const tiles = [moods.moods, moods.genres, moods.decades].flatMap(recordsOf)
  const id = tiles.map((tile) => textOf(tile, 'id')).find(Boolean)
  if (!id) return run.findings.skip(MOODS, 'What is behind a tile: there are no tiles.')

  run.found.collect(
    await askJson(run, {
      subject: MOODS,
      title: 'What is behind a tile',
      call: { name: 'mood', path: `/v1/moods/${encodeURIComponent(id)}` },
      schema: 'mood',
    }),
  )
}

export async function checkStations(run: Run): Promise<void> {
  if (!run.offers('stations')) return

  const everywhere = await askStations(run, 'The list of stations')
  run.found.collect(everywhere)

  const country = textOf(run.found.first('stations'), 'country') ?? ANY_COUNTRY
  run.found.collect(await askStations(run, `The list of stations for one country (${country})`, { country }))
}

function askStations(
  run: Run,
  title: string,
  parameters?: Record<string, string>,
): Promise<Fields | undefined> {
  return askJson(run, {
    subject: STATIONS,
    title,
    call: { name: 'stations', path: '/v1/stations', ...(parameters && { parameters }) },
    schema: 'stations',
  })
}

function checkRows({ findings }: Run, rows: Fields[]): void {
  const ownRows = rows.filter((row) => row.category === undefined)
  const emptyRow = rows.find(isEmpty)
  const ids = rows.map((row) => textOf(row, 'id')).filter((id) => id !== undefined)
  const repeatedId = ids.find((id, index) => ids.indexOf(id) !== index)

  if (rows.length > MOST_ROWS) {
    findings.warn(
      HOME,
      `There are ${rows.length} rows, and the app shows only the first ${MOST_ROWS}.`,
      'Put the best rows first, or send fewer.',
    )
  }

  if (ownRows.length > MOST_OWN_ROWS) {
    findings.warn(
      HOME,
      `${ownRows.length} rows have no "category", and the app shows at most ${MOST_OWN_ROWS} of those.`,
      'Give a row a category when one fits, or send fewer.',
    )
  }

  if (repeatedId) {
    findings.warn(
      HOME,
      `Several rows have the id "${repeatedId}".`,
      'Give every row an id of its own, and keep it.',
    )
  }

  if (emptyRow) {
    findings.warn(
      HOME,
      `The row "${titleOf(emptyRow) ?? ''}" is empty, and the app leaves it out.`,
      'Send a row only when it has entries.',
    )
  }
}

function isEmpty(row: Fields): boolean {
  const lists = ROW_LISTS.map((name) => row[name]).filter(Array.isArray)
  return lists.length > 0 && lists.every((list) => list.length === 0)
}
