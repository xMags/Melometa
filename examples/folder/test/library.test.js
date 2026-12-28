import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { readLibrary } from '../library.js'

const WAV_HEADER_BYTES = 44
const SILENT_BYTES = 800

test('names come from folders and files', async (t) => {
  const folder = await makeFolder(t, [
    'Anna Example/First Album/01 Morning.wav',
    'Anna Example/Loose.wav',
    'Alone.wav',
  ])
  const { songs } = await readLibrary(folder)
  const found = [...songs.values()].map(({ title, artists, album }) => ({ title, artists, album }))

  assert.deepEqual(found, [
    { title: 'Alone', artists: ['Unknown artist'], album: undefined },
    { title: 'Morning', artists: ['Anna Example'], album: 'First Album' },
    { title: 'Loose', artists: ['Anna Example'], album: undefined },
  ])
})

test('track numbers are taken off in all their forms', async (t) => {
  const names = ['01 One', '02. Two', '03 - Three', '1-04 Four', '05_Five', '10 99 Balloons', '1999']
  const folder = await makeFolder(
    t,
    names.map((name) => `Artist/Album/${name}.wav`),
  )

  const { songs } = await readLibrary(folder)
  const titles = [...songs.values()].map(({ title }) => title)

  assert.deepEqual(titles.sort(), ['1999', '99 Balloons', 'Five', 'Four', 'One', 'Three', 'Two'])
})

test('pages hold their songs in order', async (t) => {
  const folder = await makeFolder(t, [
    'A/B/10 Last.wav',
    'A/B/2 Second.wav',
    'A/B/1 First.wav',
    'A/C/1 Other.wav',
  ])
  const { albums, artists } = await readLibrary(folder)

  const [album] = [...albums.values()].filter(({ title }) => title === 'B')
  assert.deepEqual(
    album.songs.map(({ title }) => title),
    ['First', 'Second', 'Last'],
  )

  const [artist] = artists.values()
  assert.deepEqual(
    artist.albums.map(({ title }) => title),
    ['B', 'C'],
  )
  assert.equal(artist.songs.length, 4)
  assert.equal(artist.songs[0].albumId, album.id)
})

test('ids stay the same and are not paths', async (t) => {
  const paths = ['A/B/1 First.wav', 'A/B/2 Second.wav']
  const one = await readLibrary(await makeFolder(t, paths))
  const other = await readLibrary(await makeFolder(t, paths))

  assert.deepEqual([...one.songs.keys()], [...other.songs.keys()])
  assert.match([...one.songs.keys()][0], /^[0-9a-f]{24}$/)
  assert.equal(one.files.get('../../secret.wav'), undefined)
})

test('other files and links are left out', async (t) => {
  const outside = await makeFolder(t, ['Artist/Album/1 Outside.wav'])
  const folder = await makeFolder(t, ['Artist/Album/1 Inside.wav', 'Artist/Album/cover.jpg'])
  await symlink(outside, join(folder, 'Linked'), 'junction')

  const { songs } = await readLibrary(folder)

  assert.deepEqual(
    [...songs.values()].map(({ title }) => title),
    ['Inside'],
  )
})

test('a folder that is not there is named', async (t) => {
  const folder = await makeFolder(t, ['song.wav'])

  await assert.rejects(readLibrary(join(folder, 'missing')), /There is no folder .*missing/)
  await assert.rejects(readLibrary(join(folder, 'song.wav')), /There is no folder/)
})

test('the newest songs come first', async (t) => {
  const folder = await makeFolder(t, ['A/B/1 Old.wav'])
  const newer = join(folder, 'A', 'B', '0 New.wav')
  await new Promise((resolve) => setTimeout(resolve, 30))
  await writeSilence(newer)
  await utimes(newer, new Date(), new Date())

  const { newest } = await readLibrary(folder)

  assert.deepEqual(
    newest.map(({ title }) => title),
    ['New', 'Old'],
  )
})

async function makeFolder(t, paths) {
  const folder = await mkdtemp(join(tmpdir(), 'addon-music-'))
  t.after(() => rm(folder, { recursive: true }))

  for (const path of paths) await writeSilence(join(folder, path))
  return folder
}

async function writeSilence(path) {
  const file = Buffer.alloc(WAV_HEADER_BYTES + SILENT_BYTES)
  file.write('RIFF', 0)
  file.writeUInt32LE(file.length - 8, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(8000, 24)
  file.writeUInt32LE(16000, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(SILENT_BYTES, 40)

  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, file)
}
