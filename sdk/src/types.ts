/** A value, a promise of one, or nothing when the addon doesn't have it. */
export type Answer<Value> = Value | null | undefined | Promise<Value | null | undefined>

/** What every function gets, whatever else it is asked. */
export interface Caller {
  /** The key this caller used. Undefined when the addon works without keys. */
  key: string | undefined

  /** Fires when the caller leaves early. Hand it to `fetch` to stop work that nobody waits for. */
  signal: AbortSignal
}

/** Names one thing of this addon. */
export interface WithId {
  /** The id the addon gave. It comes from outside: look it up, and never build a file path from it. */
  id: string
}

export interface WithCountry {
  /** Two letters, such as `in`: the listener's music region. Undefined for the whole world. */
  country?: string | undefined
}

export interface WithLanguage {
  /** The language for titles, such as `hi`. */
  language?: string | undefined
}

/** What the app knows about a song that came from somewhere else. */
export interface SongDetails {
  title: string

  /** The main artist first. Empty when nobody is known. */
  artists: string[]
  album?: string | undefined
  durationMs?: number | undefined
  musicBrainzId?: string | undefined
}

export interface LyricsDetails extends SongDetails {
  /** Set when the song came from this addon. */
  songId?: string | undefined
}

/** What the songs should go with: one of the ids, the details of a song, or both. */
export interface RadioDetails extends Omit<SongDetails, 'title'> {
  title?: string | undefined
  songId?: string | undefined
  artistId?: string | undefined
  albumId?: string | undefined
  playlistId?: string | undefined
}

export interface SearchDetails extends WithCountry {
  /** What the listener typed. Empty when nothing was. */
  q: string
}

export interface StationsDetails extends WithCountry {
  /** Look for this name everywhere. Undefined for a country's stations. */
  q?: string | undefined
}

export interface ImportDetails {
  /** The address of a playlist or an album that the listener pasted. */
  url: string
}

export interface Song {
  id: string
  title: string
  artists: string[]

  /** The id of the first artist. Makes "Go to artist" open a page. */
  artistId?: string
  album?: string

  /** Makes "Go to album" open a page. */
  albumId?: string
  durationMs?: number

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Album {
  id: string
  title: string
  artists?: string[]
  kind?: 'album' | 'single' | 'ep'
  year?: number

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Artist {
  id: string
  name: string

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Playlist {
  id: string
  title: string
  owner?: string
  songCount?: number

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Podcast {
  id: string
  title: string
  author?: string

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Episode {
  id: string
  title: string

  /** The name of the show. */
  podcast: string
  podcastId?: string

  /** A day, such as `2026-05-04`. */
  publishedOn?: string
  durationMs?: number

  /** Must open without the key. */
  artworkUrl?: string
}

export interface Station {
  id: string
  name: string

  /** Two letters, such as `IN`. */
  country?: string

  /** In English, such as `tamil`. The app reads the first 3. */
  languages?: string[]

  /** What it plays, in English, such as `pop`. The app reads the first 12. */
  tags?: string[]

  /** The station's logo: close to square, at least 120 pixels wide and high. Must open without the key. */
  artworkUrl?: string
}

/** A song that may be the one the app asked for. The app compares it and chooses. */
export interface Match {
  id: string
  title: string
  artist?: string
  durationMs?: number
}

/** A part that isn't the song, such as talking before it. */
export interface Skip {
  startMs: number
  endMs: number
}

/** Sound from an address. The kit fetches it, follows redirects and passes the sound on. */
export interface SoundFromUrl {
  /** An `http://` or `https://` address of the sound itself, not of a web page or a playlist file. */
  url: string | URL

  /** Sent to that address, for example when it wants a key of its own. */
  headers?: Record<string, string>
}

/** Sound from a file on this computer. */
export interface SoundFromFile {
  file: string | URL
}

export type Sound = SoundFromUrl | SoundFromFile

export interface SearchAnswer {
  /** The list whose first entry is the best match of all. The app shows it large above the others. */
  top?: 'songs' | 'artists' | 'albums' | 'playlists'
  songs: Song[]

  /** Videos go here and not between the songs. */
  videos?: Song[]
  albums?: Album[]
  artists?: Artist[]
  playlists?: Playlist[]
  podcasts?: Podcast[]
}

export interface ArtistPage extends Artist {
  description?: string
  songs?: Song[]
  albums?: Album[]
  singles?: Album[]
  videos?: Song[]
  playlists?: Playlist[]
  similarArtists?: Artist[]
}

export interface AlbumPage extends Album {
  description?: string

  /** In order. */
  songs: Song[]
}

export interface PlaylistPage extends Playlist {
  description?: string

  /** In order. */
  songs: Song[]
}

export interface PodcastPage extends Podcast {
  description?: string

  /** The newest first. */
  episodes: Episode[]
}

/** Says what a row is. The app then shows it once, under its own title and in its usual place. */
export type HomeCategory =
  | 'new-songs'
  | 'new-releases'
  | 'biggest-hits'
  | 'popular-artists'
  | 'top-songs'
  | 'popular-albums'
  | 'genre-charts'
  | 'countries'

export interface HomeRowDetails {
  /** Stays the same from one answer to the next. */
  id: string
  title: string

  /** Leave it out for a row of the addon's own. */
  category?: HomeCategory

  /** Whose list it is, such as `IN`. Leave it out when it is the whole world's. */
  country?: string
}

/** A row on Home. It holds one list. */
export type HomeRow = HomeRowDetails &
  (
    | { songs: Song[] }
    | { albums: Album[] }
    | { artists: Artist[] }
    | { playlists: Playlist[] }
    | { countries: string[] }
  )

/** A tile that leads to playlists. */
export interface MoodTile {
  id: string
  title: string

  /** Such as `#a4c5ff`. */
  color?: string
}

export interface MoodsAnswer {
  moods?: MoodTile[]
  genres?: MoodTile[]
  decades?: MoodTile[]
}

/** What is behind a tile. */
export interface MoodPage {
  title: string
  rows: { title: string; playlists: Playlist[] }[]
}

export interface Lyrics {
  /** The lines, with a line break between them. */
  text: string

  /** Shown below the text. */
  source?: string
}

/** What the app shows about an addon. */
export interface AddonDetails {
  /** Shown on the addon's card. Up to 60 characters. */
  name: string

  /** A square PNG, JPEG, WebP or SVG picture: a file on this computer, or an address with `https://`. */
  logo?: string | URL
}

/** What an addon can answer. A function may be async. Returning nothing means that there is none. */
export interface AddonFunctions {
  /** Finds a song that came from somewhere else. The most likely first. Needs `stream`. */
  match?(details: SongDetails & Caller): Answer<Match[]>

  /** Gives the sound of a song, an episode or a station. */
  stream?(details: WithId & Caller): Answer<Sound>

  /**
   * Makes a song ready, usually the next in the queue. The app isn't kept waiting for it, so `signal` never
   * fires here. Needs `stream`.
   */
  prepare?(details: WithId & Caller): void | Promise<void>

  /** Gives the best sound of a song, for keeping. Needs `stream`. */
  download?(details: WithId & Caller): Answer<Sound>

  /** Names the parts of a video that aren't the song. Needs `stream`. */
  skips?(details: WithId & Caller): Answer<Skip[]>

  /** Answers the Browse page. */
  search?(details: SearchDetails & Caller): Answer<SearchAnswer>

  artist?(details: WithId & WithCountry & Caller): Answer<ArtistPage>
  album?(details: WithId & WithCountry & Caller): Answer<AlbumPage>
  playlist?(details: WithId & WithCountry & Caller): Answer<PlaylistPage>

  /** Popular shows. Needs `podcast` and `stream`. */
  podcasts?(details: WithCountry & Caller): Answer<Podcast[]>

  /** A show with its episodes. Needs `podcasts` and `stream`. */
  podcast?(details: WithId & WithCountry & Caller): Answer<PodcastPage>

  /** Live radio, the most popular first. Needs `stream`. */
  stations?(details: StationsDetails & Caller): Answer<Station[]>

  /** Rows for Home. */
  home?(details: WithCountry & Caller): Answer<HomeRow[]>

  /** Tiles that lead to playlists. Needs `mood` and one of `artist`, `album` and `playlist`. */
  moods?(details: WithCountry & WithLanguage & Caller): Answer<MoodsAnswer>

  /** What is behind a tile. Needs `moods`. */
  mood?(details: WithId & WithCountry & WithLanguage & Caller): Answer<MoodPage>

  /** Songs that go with something, best 25 to 50. */
  radio?(details: RadioDetails & Caller): Answer<Song[]>

  /** Reads the playlist or album behind an address. */
  import?(details: ImportDetails & Caller): Answer<PlaylistPage>

  /** Finds the words of a song. */
  lyrics?(details: LyricsDetails & Caller): Answer<Lyrics>
}

/** The names of the functions that an addon can have. */
export type AddonFunction = keyof AddonFunctions

/** Everything that was put into an addon. */
export interface AddonDefinition extends AddonDetails, AddonFunctions {}

/** An addon from `createAddon`. Each of these adds the function that answers one kind of question. */
export type Addon = {
  readonly [Name in keyof AddonFunctions]-?: (answer: NonNullable<AddonFunctions[Name]>) => Addon
}

/** Decides whether a key is good. */
export type KeyCheck = (key: string) => boolean | Promise<boolean>

export interface HandlerOptions {
  /** Who may use the addon: one key, or a function that checks a key. Without it, everybody may. */
  key?: string | KeyCheck
}

export interface ServeOptions extends HandlerOptions {
  /** 26900 when left out. 0 takes any free port. */
  port?: number

  /** `127.0.0.1` when left out, for this computer only. `0.0.0.0` opens it to the home network. */
  host?: string

  /** The address people reach the addon at when it is behind a proxy. Only used for the printed link. */
  publicUrl?: string
}

export interface RunningAddon {
  /** Where the addon answers, such as `http://127.0.0.1:26900`. */
  address: string

  /** What people add in Last Music Player. */
  link: string

  /** Stops the addon, and everything it is still sending. */
  close(): Promise<void>
}
