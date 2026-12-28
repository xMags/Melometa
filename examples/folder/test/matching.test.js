import assert from 'node:assert/strict'
import { test } from 'node:test'

import { findMatches, searchLibrary } from '../matching.js'

const songs = [
  { id: '1', title: 'Morning', artists: ['Anna Example'], album: 'First Album' },
  { id: '2', title: 'Morning (Live)', artists: ['Anna Example'], album: 'On Stage' },
  { id: '3', title: 'Morning', artists: ['Somebody Else'], album: 'Other' },
  { id: '4', title: 'Morning', artists: ['Anna Example'], album: 'Best Of' },
  { id: '5', title: 'Déjà Vu', artists: ['Bjørn & Åse'] },
  { id: '6', title: '夜曲', artists: ['周杰倫'] },
  { id: '7', title: 'दिल', artists: ['Artist'] },
  { id: '8', title: 'Heart', artists: ['!!!'] },
]

const idsFor = (wanted) => findMatches(songs, { artists: [], ...wanted }).map(({ id }) => id)

test('the same title comes before a title that holds it', () => {
  assert.deepEqual(idsFor({ title: 'Morning', artists: ['Anna Example'] }), ['1', '4', '2'])
})

test('the album decides between equal songs', () => {
  assert.deepEqual(idsFor({ title: 'morning', artists: ['Anna Example'], album: 'Best of' }), ['4', '1', '2'])
})

test('another artist is no match, and one of several is enough', () => {
  assert.deepEqual(idsFor({ title: 'Morning', artists: ['Nobody'] }), [])
  assert.deepEqual(idsFor({ title: 'Morning', artists: ['Somebody Else', 'Guest'] }), ['3'])
  assert.equal(idsFor({ title: 'Morning' }).length, 4)
})

test('accents, signs and guests make no difference', () => {
  assert.deepEqual(idsFor({ title: 'Deja Vu (feat. Guest)', artists: ['Bjørn and Ase'] }), ['5'])
  assert.deepEqual(idsFor({ title: 'heart', artists: ['!!!'] }), ['8'])
})

test('other scripts are compared letter by letter', () => {
  assert.deepEqual(idsFor({ title: '夜曲', artists: ['周杰倫'] }), ['6'])
  assert.deepEqual(idsFor({ title: 'दिल', artists: ['Artist'] }), ['7'])
  assert.deepEqual(idsFor({ title: 'दल', artists: ['Artist'] }), [])
})

test('only whole words count', () => {
  assert.deepEqual(idsFor({ title: 'art' }), [])
})

test('a candidate has what the app compares', () => {
  const [first] = findMatches(songs, { title: 'Morning', artists: ['Somebody Else'] })
  assert.deepEqual(first, { id: '3', title: 'Morning', artist: 'Somebody Else' })
})

test('a search finds every word anywhere', () => {
  const library = {
    songs: new Map(songs.map((song) => [song.id, song])),
    albums: new Map([['b1', { id: 'b1', title: 'First Album', artists: ['Anna Example'], songs }]]),
    artists: new Map([['a1', { id: 'a1', name: 'Anna Example', songs, albums: [] }]]),
  }

  const found = searchLibrary(library, 'anna first')
  assert.deepEqual(
    found.songs.map(({ id }) => id),
    ['1'],
  )
  assert.deepEqual(found.albums, [{ id: 'b1', title: 'First Album', artists: ['Anna Example'] }])
  assert.deepEqual(found.artists, [])

  assert.deepEqual(searchLibrary(library, 'ANNA').artists, [{ id: 'a1', name: 'Anna Example' }])
  assert.deepEqual(searchLibrary(library, '  '), { songs: [], albums: [], artists: [] })
})
