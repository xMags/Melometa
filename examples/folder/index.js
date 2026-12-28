import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createAddon, serve } from 'last-music-addon'

import { readLibrary } from './library.js'
import { findMatches, searchLibrary } from './matching.js'

const PORT = 26901
const KEY_FILE = new URL('./key.txt', import.meta.url)
const KEY_BYTES = 24
const RECENT_SONGS = 50

const folder = process.argv[2] ?? process.env.MUSIC_FOLDER

try {
  await start()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

async function start() {
  if (!folder) throw new Error('Which folder has your music? Start it like this: node index.js "D:/Music"')

  const library = await readLibrary(folder)
  console.log(`Songs found: ${library.songs.size}`)

  const sound = ({ id }) => {
    const file = library.files.get(id)
    return file && { file }
  }

  const addon = createAddon({
    name: 'My music folder',
    logo: new URL('./logo.svg', import.meta.url),
  })

  addon.match((song) => findMatches([...library.songs.values()], song))
  addon.stream(sound)
  addon.download(sound)
  addon.search(({ q }) => searchLibrary(library, q))
  addon.album(({ id }) => library.albums.get(id))
  addon.artist(({ id }) => library.artists.get(id))
  addon.home(() => [
    { id: 'recently-added', title: 'Recently added', songs: library.newest.slice(0, RECENT_SONGS) },
  ])

  const key = await readOrMakeKey()

  // Prints its own message when it can't start.
  serve(addon, { port: PORT, key })
}

/** The key stays the same from one start to the next, so the link keeps working. */
async function readOrMakeKey() {
  try {
    return (await readFile(KEY_FILE, 'utf8')).trim()
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const key = randomBytes(KEY_BYTES).toString('base64url')
  await writeFile(KEY_FILE, key, { mode: 0o600 })
  return key
}
