import { createHash } from 'node:crypto'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, extname, join, relative, sep } from 'node:path'

const SOUND_FILES = new Set(['.mp3', '.m4a', '.aac', '.flac', '.wav', '.ogg', '.oga', '.opus', '.webm'])
const TRACK_NUMBER = /^\d{1,3}([-.]\d{1,3})?[\s._-]+(?=\S)/
const UNKNOWN_ARTIST = 'Unknown artist'
const ID_LENGTH = 24

/**
 * Reads a folder with songs in `Artist/Album/01 Title.mp3`.
 *
 * Everything is found by id in a map. An id from outside is never part of a path, so nobody can ask for
 * a file that isn't in the library.
 */
export async function readLibrary(folder) {
  const root = await openRoot(folder)
  const files = await findSoundFiles(root)
  files.sort((one, other) => one.path.localeCompare(other.path, undefined, { numeric: true }))

  const library = { songs: new Map(), files: new Map(), albums: new Map(), artists: new Map(), newest: [] }
  for (const { path } of files) addSong(library, root, path)

  library.newest = files
    .toSorted((one, other) => other.addedOn - one.addedOn)
    .map(({ path }) => library.songs.get(songId(root, path)))
  return library
}

async function openRoot(folder) {
  try {
    const root = await realpath(folder)
    if ((await stat(root)).isDirectory()) return root
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  throw new Error(`There is no folder ${folder}. Check how it is written.`)
}

async function findSoundFiles(folder) {
  const entries = await readdir(folder, { withFileTypes: true })
  const found = await Promise.all(entries.map((entry) => readEntry(folder, entry)))
  return found.flat()
}

async function readEntry(folder, entry) {
  const path = join(folder, entry.name)

  // A link is neither a folder nor a file here, so nothing outside the music folder gets in.
  if (entry.isDirectory()) return findSoundFiles(path)
  if (!entry.isFile() || !SOUND_FILES.has(extname(entry.name).toLowerCase())) return []

  const { birthtimeMs, mtimeMs } = await stat(path)
  return [{ path, addedOn: birthtimeMs || mtimeMs }]
}

function addSong(library, root, path) {
  const folders = relative(root, path).split(sep).slice(0, -1)
  const [artistName = UNKNOWN_ARTIST, albumTitle] = folders

  const artist = findOrAddArtist(library, artistName)
  const album = albumTitle && findOrAddAlbum(library, artist, albumTitle)

  const song = {
    id: songId(root, path),
    title: readTitle(path),
    artists: [artistName],
    artistId: artist.id,
    ...(album && { album: album.title, albumId: album.id }),
  }

  library.songs.set(song.id, song)
  library.files.set(song.id, path)
  artist.songs.push(song)
  album?.songs.push(song)
}

function findOrAddArtist({ artists }, name) {
  const id = makeId('artist', name)
  if (!artists.has(id)) artists.set(id, { id, name, songs: [], albums: [] })

  return artists.get(id)
}

function findOrAddAlbum({ albums }, artist, title) {
  const id = makeId('album', artist.name, title)
  if (albums.has(id)) return albums.get(id)

  const album = { id, title, artists: [artist.name] }
  artist.albums.push(album)

  const page = { ...album, songs: [] }
  albums.set(id, page)
  return page
}

function readTitle(path) {
  return basename(path, extname(path)).replace(TRACK_NUMBER, '')
}

/** The same file has the same id on every start, and on every system. */
function songId(root, path) {
  return makeId('song', ...relative(root, path).split(sep))
}

function makeId(...parts) {
  return createHash('sha256').update(parts.join('/')).digest('hex').slice(0, ID_LENGTH)
}
