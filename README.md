<div align="center">
  <img src="docs/images/logo.svg" alt="" width="112" height="112">

  <h1>Last Music Addons</h1>

  <p>
    Addons bring music, live radio, podcasts and lyrics to
    <a href="https://github.com/xMags/Last-Music-Player">Last Music Player</a>.<br>
    Here are the official ones, and all you need to build your own.
  </p>

  <p>
    <a href="#official-addons">Official addons</a> ·
    <a href="#build-your-own">Build your own</a> ·
    <a href="#whats-in-here">What's in here</a> ·
    <a href="#who-is-responsible">Who is responsible</a>
  </p>
</div>

> [!NOTE]
> Addons come with version 2.0 of the player, which isn't released yet.

## Official addons

Both are built into the player, so there is nothing to install. You can switch them off on its **Addons** page.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <br>
      <a href="melometa"><img src="melometa/docs/images/logo.svg" alt="" width="80" height="80"><br><strong>Melometa</strong></a>
      <p>Search, artist and album pages, lyrics, and a Home for your country. It finds music, but plays none.</p>
      <br>
    </td>
    <td width="50%" align="center" valign="top">
      <br>
      <a href="https://github.com/xMags/Last-Music-Player/tree/main/src/core/radiometa"><img src="docs/images/radiometa.svg" alt="" width="80" height="80"><br><strong>Radiometa</strong></a>
      <p>Live radio from around the world, with a dial for each country. Its code is part of the player.</p>
      <br>
    </td>
  </tr>
</table>

## Build your own

An addon is a small web server that answers a few questions, such as "which stations do you have?" and
"play me this one". It can do one thing or many. This is a whole one:

```js
import { createAddon, serve } from 'last-music-addon'

const STATIONS = [
  { id: 'kitchen', name: 'Kitchen FM', url: 'https://radio.example.com/kitchen.mp3' },
  { id: 'attic', name: 'Attic Radio', url: 'https://radio.example.com/attic.mp3' },
]

const addon = createAddon({ name: 'My stations' })

addon.stations(() => STATIONS)
addon.stream(({ id }) => STATIONS.find((station) => station.id === id))

serve(addon)
```

Start it with Node.js, and it prints a link. Paste that link on the player's **Addons** page, and the
stations are on its Live radio page.

- **[Build your first addon](docs/FIRST_ADDON.md)** explains it step by step. It takes about ten minutes.
- **[The kit](sdk)** for JavaScript and TypeScript answers the player's calls, checks keys and sends sound,
  so you write only what your addon does.
- **[The protocol](protocol)** is all an addon in any other language needs.
- **The checker** acts like the player and tells you in plain words what is wrong with an addon, in any
  language:

  ```
  npx last-music-addon check http://127.0.0.1:26900/manifest.json
  ```

## What's in here

| Folder | What it holds |
| --- | --- |
| [`protocol`](protocol) | What addons and the player say to each other, with a schema and a sample of every answer |
| [`sdk`](sdk) | The kit and the checker |
| [`examples/radio`](examples/radio) | A live radio addon that anybody may use |
| [`examples/folder`](examples/folder) | An addon that plays a folder of music, with a key |
| [`melometa`](melometa) | Melometa's daily lists and the program that makes them |

## Who is responsible

Anyone can write an addon. Apart from Melometa and Radiometa, addons aren't made, checked or hosted here.

- **If you add one,** you trust whoever runs it: it sees what you search for and play. Only add an addon
  you run yourself or trust.
- **If you run one,** you are responsible for what it offers. Make sure you may use and share it.

## Licence

Melometa and everything else here is free software under the
[GNU General Public License v3.0](LICENSE), like the player, with one exception: the kit, the protocol,
the examples and the code shown in the guides are under the [MIT licence](sdk/LICENSE), so the addon you
build may have any licence you like.

The data in Melometa's lists has [its own terms](melometa#licences).
