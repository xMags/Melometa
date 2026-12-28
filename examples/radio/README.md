<img src="logo.svg" alt="" width="72" height="72">

# Live radio

An addon that puts stations of your choice on the **Live radio** page. It works without a key.

## Start it

You need [Node.js](https://nodejs.org) 22 or newer and this whole repository, because the example uses the
kit in its `sdk` folder. In the top folder, run this once:

```
npm install
npm run build
```

Then start the addon:

```
node examples/radio/index.js
```

It prints a link. Add that on the **Addons** page of Last Music Player.

To use the example on its own, copy its folder somewhere else and
[install the kit](../../sdk#your-first-addon) in it.

## Your own stations

The stations are in [stations.json](stations.json). Replace them with yours, then start the addon
again.

| Field | Meaning |
| --- | --- |
| `id` | Any text, different for each station. Keep it, because the app stores it |
| `name` | Shown on the page, and what a search looks for |
| `country` | Two capital letters, such as `FR` |
| `languages`, `tags` | In English. The app sorts the stations by them |
| `url` | The address of the sound itself, as MP3 or AAC. A web page or an `.m3u8` file doesn't work |

The addresses in the list are the broadcasters' own. Only add stations that may be listened to
freely, and look on their website for the address: many publish it.
