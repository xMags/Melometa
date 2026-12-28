# Build your first addon

You make a small live radio addon, hear it in Last Music Player, and then add to it. You need a text
editor and [Node.js](https://nodejs.org) 22 or newer. To see which one you have, type `node --version` in a
terminal.

## 1. Make a folder for it

In a terminal:

```
mkdir my-radio
cd my-radio
npm install last-music-addon
```

The last line gets the [kit](../sdk), which talks to the player for you.

## 2. Write the addon

Make a file named `index.mjs` in that folder:

```js
import { serve } from 'last-music-addon'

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

serve({
  name: 'My radio',
  stations: () => STATIONS,
  stream: ({ id }) => STATIONS.find((station) => station.id === id),
})
```

- `stations` answers with the list. Each station needs an `id` of your choice and a `name`.
- `stream` answers with the address of the sound for one `id`. The kit fetches the sound from there and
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

Open **Addons** in the player, choose **Add a playback addon** and paste the link. Your stations are on
the **Live radio** page.

The addon works as long as its program runs. After a change to `index.mjs`, stop it with `Ctrl+C` and start
it again.

## 5. Find stations by name

The player's search sends what somebody typed as `q`. Change `stations` so that it answers it:

```js
  stations: ({ q }) => STATIONS.filter((station) => matches(station.name, q)),
```

and add this at the end of the file:

```js
function matches(name, searched = '') {
  return name.toLowerCase().includes(searched.toLowerCase())
}
```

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

The [kit's page](../sdk) lists them all, and the [protocol](../protocol) says exactly what each answer
may hold.

**Use a key.** So far anybody who reaches the addon can use it. With a key, only people with the full link
can:

```js
serve(addon, { key: process.env.ADDON_KEY })
```

**Use it on other devices.** The addon answers only on your own PC until you allow more. `host: '0.0.0.0'`
opens it to your home network. From the internet it needs an address with `https://`, for example through a
reverse proxy, and it should have a key.

**Look at a bigger one.** [`examples/folder`](../examples/folder) plays the music in a folder, with search,
pages, a row on Home and a key.
