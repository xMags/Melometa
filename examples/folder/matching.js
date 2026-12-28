const MOST_CANDIDATES = 10
const MOST_RESULTS = 60
const GUESTS = /\s[([]?(feat|ft|featuring)\b.*$/i
const ACCENTS = /[\u0300-\u036f]/g
const BETWEEN_WORDS = /[^\p{L}\p{M}\p{N}]+/gu

/** The songs that may be the one the app asks for, the most likely first. The app chooses. */
export function findMatches(songs, wanted) {
  return songs
    .map((song) => ({ song, score: scoreSong(song, wanted) }))
    .filter(({ score }) => score > 0)
    .sort((one, other) => other.score - one.score)
    .slice(0, MOST_CANDIDATES)
    .map(({ song }) => ({ id: song.id, title: song.title, artist: song.artists.join(', ') }))
}

/** Finds what holds every word of the search. */
export function searchLibrary({ songs, albums, artists }, q) {
  const words = simplify(q).split(' ').filter(Boolean)
  const find = (entries, describe) => {
    if (words.length === 0) return []

    const holdsEveryWord = (entry) => {
      const text = simplify(describe(entry).join(' '))
      return words.every((word) => text.includes(word))
    }
    return [...entries.values()].filter(holdsEveryWord).slice(0, MOST_RESULTS)
  }

  return {
    songs: find(songs, ({ title, artists, album }) => [title, ...artists, album ?? '']),
    albums: find(albums, ({ title, artists }) => [title, ...artists]).map(({ songs, ...album }) => album),
    artists: find(artists, ({ name }) => [name]).map(({ id, name }) => ({ id, name })),
  }
}

function scoreSong(song, { title, artists, album }) {
  const titleScore = scoreTitle(song.title, title)
  if (titleScore === 0 || !isBySomeOf(song.artists, artists)) return 0

  const isOnAlbum = album && song.album && simplify(song.album) === simplify(album)
  return titleScore + (isOnAlbum ? 1 : 0)
}

function scoreTitle(title, wantedTitle) {
  const own = simplify(title.replace(GUESTS, ''))
  const wanted = simplify(wantedTitle.replace(GUESTS, ''))

  if (own === wanted) return 4
  return holdsWords(own, wanted) ? 2 : 0
}

function isBySomeOf(artists, wantedArtists) {
  if (wantedArtists.length === 0) return true

  return artists
    .map(simplify)
    .some((own) =>
      wantedArtists.map(simplify).some((wanted) => holdsWords(own, wanted) || holdsWords(wanted, own)),
    )
}

/** Whole words only, so that "Art" isn't found in "Heart". */
function holdsWords(text, words) {
  return ` ${text} `.includes(` ${words} `)
}

/** File names can't hold every sign and people write accents differently, so only words are compared. */
function simplify(text) {
  const words = text
    .normalize('NFKD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(BETWEEN_WORDS, ' ')
    .trim()

  // A name can be made of signs only, such as "!!!".
  return words || text.trim().toLowerCase()
}
