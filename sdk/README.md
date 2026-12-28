# last-music-addon

Write an addon for [Last Music Player](https://github.com/xMags/Last-Music-Player) in JavaScript or
TypeScript. You write a function for each thing your addon offers. The kit does the rest: the web
server, keys, skipping through songs, passing live radio on, and the answers the app expects.

It needs [Node.js](https://nodejs.org) 22 or newer and nothing else.

## Your first addon

Download [last-music-addon-1.0.0.tgz](https://github.com/xMags/Last-Music-Addons/releases/download/kit-1.0.0/last-music-addon-1.0.0.tgz)
into the folder of your addon and install it there:

```
npm install ./last-music-addon-1.0.0.tgz
```

The kit comes from this repository only. It isn't on npmjs.com, so don't install a package of the same
name from there.

Save this as `index.mjs`, with the address of a station you like:

```js
import { createAddon, serve } from 'last-music-addon'

const ADDRESSES = { one: 'https://radio.example.com/one.mp3' }

const addon = createAddon({ name: 'Kitchen radio' })

addon.stations(() => [{ id: 'one', name: 'Radio One' }])
addon.stream(({ id }) => ({ url: ADDRESSES[id] }))

serve(addon)
```

Start it with `node index.mjs`. It prints a link. Add that on the **Addons** page of the app.
[Build your first addon](../docs/FIRST_ADDON.md) explains it step by step.

Two larger ones to start from: [live radio](../examples/radio) and
[your own music folder](../examples/folder).

## Functions

Add the ones you want, such as `addon.search(({ q }) => ...)`, and leave out the rest. The app only asks
for what is there. Add them all before `serve`.

| Function | Gets | Returns | Needs |
| --- | --- | --- | --- |
| `match` | `title`, `artists`, `album`, `durationMs`, `musicBrainzId` | A list of songs that may be the one, the most likely first | `stream` |
| `stream` | `id` | `{ url, headers }` or `{ file }` | |
| `prepare` | `id` | Nothing. Makes a song ready that is played soon | `stream` |
| `download` | `id` | As `stream`, in the best sound | `stream` |
| `skips` | `id` | A list of `{ startMs, endMs }` | `stream` |
| `search` | `q`, `country` | `{ songs, albums, artists, ... }` | |
| `artist`, `album`, `playlist` | `id`, `country` | The page | |
| `podcasts` | `country` | A list of shows | `podcast`, `stream` |
| `podcast` | `id`, `country` | A show with its `episodes` | `podcasts`, `stream` |
| `stations` | `country`, `q` | A list of stations | `stream` |
| `home` | `country` | A list of rows | |
| `moods` | `country`, `language` | `{ moods, genres, decades }` | `mood` and a page |
| `mood` | `id`, `country`, `language` | `{ title, rows }` | `moods` |
| `radio` | `songId`, `artistId`, `albumId`, `playlistId`, and a song's details | A list of songs | |
| `import` | `url` | A playlist with its `songs` | |
| `lyrics` | A song's details, `songId` | `{ text, source }` | |

- Each function gets one object, and can be added once. What the app didn't send is `undefined` in it.
- A function may be `async`.
- Returning nothing means that there is none.
- The app gets the lists as you return them, with fields it doesn't know. Leave out what is private.
- Every function also gets `key`, the key this listener used, and `signal`, which fires when the app
  stops waiting. Hand it to `fetch`, and work that nobody needs any more stops.

Your editor shows the fields of songs, albums and the rest. The [protocol](../protocol) explains
what the app does with them.

An `id` is any text of up to 200 characters. It comes back from outside, so look it up in a list of
your own. Never build a file path from it.

## Sound

`stream` and `download` say where the sound is:

```js
addon.stream(({ id }) => ({ file: songs.get(id).path }))
```

```js
addon.stream(({ id }) => ({
  url: `https://music.example.com/${encodeURIComponent(id)}.mp3`,
  headers: { 'X-Key': '...' },
}))
```

- With `file` the kit sends a file from this computer, and any part of it the app asks for.
- With `url` the kit fetches the sound and passes it on. It follows redirects, and live radio runs
  for as long as somebody listens. The address has to lead to the sound itself. A web page or a
  playlist file (`.m3u8`, `.pls`) doesn't work, and the console says so. The listener's key is never
  sent there.

## Options

```js
serve(addon, { port: 26900, host: '0.0.0.0', key: 'a long secret' })
```

| Option | Meaning |
| --- | --- |
| `port` | `26900` when left out |
| `host` | `127.0.0.1` when left out: only this computer can use the addon. `0.0.0.0` opens it to your home network |
| `key` | Who may use the addon. Without it, everybody who can reach it |
| `publicUrl` | The address people reach it at when it is behind a proxy, such as `https://music.example.com`. Only used for the printed link |

`serve` gives back a promise of `{ address, link, close }`. When the addon can't start, for example
because the port is taken, it prints why and the promise fails.

A `logo` beside the `name` is the picture on the addon's card: a square PNG, JPEG, WebP or SVG
file, or an address with `https://`.

```js
const addon = createAddon({ name: 'Kitchen radio', logo: new URL('./logo.svg', import.meta.url) })
```

### Keys

One key for everybody you trust:

```js
serve(addon, { key: process.env.ADDON_KEY })
```

A key for each person, checked by a function that may be `async`:

```js
serve(addon, { key: (key) => people.has(key) })
```

The key is part of the link. Whoever has the link can use the addon. When `key` is there but empty, for
example because `ADDON_KEY` isn't set, the addon doesn't start.

### A server of your own

`addonHandler` answers for an addon inside a server you already have:

```js
import { createServer } from 'node:http'
import { addonHandler } from 'last-music-addon'

createServer(addonHandler(addon, { key: 'a long secret' })).listen(8080)
```

## Errors

Throw an `AddonError` to answer with a status and a message of your own:

```js
import { AddonError } from 'last-music-addon'

throw new AddonError(400, "This addon can't read such links")
```

Any other error is printed in the console for you. The app only hears that something went wrong,
and asks the next addon.

## Check it

While your addon runs, this asks it everything the app would, and says what is missing. It works
for addons in any language. Run it in the folder where you installed the kit:

```
npx last-music-addon check http://127.0.0.1:26900/manifest.json
```

It tries songs that the addon lists. When yours lists none, name one that it knows:
`--query "Example Song"`.

## License

[MIT](LICENSE)
