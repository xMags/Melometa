# Build your first addon

You make a small live radio addon, hear it in Last Music Player, and then add to it. You need a text
editor and [Node.js](https://nodejs.org) 22 or newer. To see which one you have, type `node --version` in a
terminal.

## 1. Make a folder for it

Make an empty folder named `my-radio`. Download the [kit](../sdk) into it, which talks to the player for
you: [last-music-addon-1.0.0.tgz](https://github.com/xMags/Last-Music-Addons/releases/download/kit-1.0.0/last-music-addon-1.0.0.tgz).

Then open a terminal in that folder and install the kit:

```
npm install ./last-music-addon-1.0.0.tgz
```

## 2. Write the addon

Make a file named `index.mjs` in that folder:

```js
import { createAddon, serve } from 'last-music-addon'

const STATIONS = [
  {
    id: 'fip',
    name: 'FIP',
    tags: ['eclectic', 'jazz'],
    url: 'https://icecast.radiofrance.fr/fip-midfi.mp3',
  },
  {
    id: 'nrk-jazz',
    name: 'NRK Jazz',
    tags: ['jazz'],
    url: 'https://lyd.nrk.no/nrk_radio_jazz_mp3_h',
  },
]

const addon = createAddon({ name: 'My radio' })

addon.stations(() => STATIONS)
addon.stream(({ id }) => STATIONS.find((station) => station.id === id))

serve(addon)
```

- `createAddon` starts an addon with its name. Below it, you add one function for each thing it offers.
- `addon.stations` answers with the list. Each station needs an `id` of your choice and a `name`.
- `addon.stream` answers with the address of the sound for one `id`. The kit fetches the sound from there and
  passes it on. When there is no such station, `find` gives nothing, and the player is told so.

The two stations are from France and Norway, at the broadcasters' own addresses. Put your own in their
place when it works.

## 3. Start and check it

```
node index.mjs
```

It prints a link and keeps running. Leave it open, and check the addon from a second terminal in the
same folder:

```
npx last-music-addon check http://127.0.0.1:26900/manifest.json
```

The checker asks what the player would ask, and says what to change if something is wrong.

## 4. Add it to the player

Open **Addons** in the player, choose **Add a playback addon** and paste the link. A card with the addon's
name appears and says **Ready**. Your stations are on the **Live radio** page.

The addon works as long as its program runs. After a change to `index.mjs`, stop it with `Ctrl+C` and start
it again.

## 5. Find stations by name

The player's search sends what somebody typed as `q`. Change the line with `addon.stations` so that it answers it:

```js
addon.stations(({ q }) => STATIONS.filter((station) => matches(station.name, q)))
```

and add this at the end of the file:

```js
function matches(name, searched = '') {
  return name.toLowerCase().includes(searched.toLowerCase())
}
```

Start the addon again. To see what the player gets, open `http://127.0.0.1:26900/v1/stations?q=jazz` in a
browser.

## Where to go from here

**Offer something else.** Every other kind works the same way: one function that answers one question.

| To offer | Write |
| --- | --- |
| Songs people can search for | `search` and `stream` |
| Pages for artists and albums | `artist` and `album` |
| Podcasts | `podcasts`, `podcast` and `stream` |
| Rows on Home | `home`, and `stream` for songs in them |
| Any song the player knows | `match` and `stream` |
| Lyrics | `lyrics` |

A whole lyrics addon, for one song:

```js
import { createAddon, serve } from 'last-music-addon'

const LYRICS = { 'example song': 'First line\nSecond line' }

const addon = createAddon({ name: 'My lyrics' })

addon.lyrics(({ title }) => {
  const text = LYRICS[title.toLowerCase()]
  return text ? { text, source: 'My lyrics' } : undefined
})

serve(addon, { port: 26901 })
```

Each addon needs a `port` of its own, and `26900` is taken by the first one. This one lists no songs, so
tell the checker which one to ask for:

```
npx last-music-addon check http://127.0.0.1:26901/manifest.json --query "Example Song"
```

The [kit's page](../sdk) lists every function and what it gets, and the [protocol](../protocol) says exactly
what each answer may hold.

**Use a key.** So far anybody who reaches the addon can use it. With a key, only people with the full link
can. Give `serve` the key beside the addon:

```js
serve(addon, { port: 26901, key: process.env.ADDON_KEY })
```

This reads the key from a setting of the terminal, so it isn't in your code. Make up a long one and set it
before you start the addon:

| Terminal | Command |
| --- | --- |
| PowerShell on Windows | `$env:ADDON_KEY = 'a-long-secret'` |
| macOS and Linux | `export ADDON_KEY='a-long-secret'` |

The key becomes part of the link, so add the newly printed link to the player.

**Use it on other devices.** The addon answers only on your own PC until you allow more. `host: '0.0.0.0'`
opens it to your home network. From the internet it needs an address with `https://`, for example through a
reverse proxy, and it should have a key.

**Look at a bigger one.** [`examples/folder`](../examples/folder) plays the music in a folder, with search,
pages, a row on Home and a key.
