<img src="logo.svg" alt="" width="72" height="72">

# Your music folder

An addon that plays the songs in a folder on your computer. They show up in a search, have artist
and album pages, and play when a playlist from somewhere else holds a song you have.

## Start it

You need [Node.js](https://nodejs.org) 22 or newer and this whole repository, because the example uses the
kit in its `sdk` folder. In the top folder, run this once:

```
npm install
npm run build
```

Then start the addon:

```
node examples/folder/index.js "D:/Music"
```

Or set `MUSIC_FOLDER` to the folder and leave it out of the command.

It prints a link. Add that on the **Addons** page of Last Music Player.

To use the example on its own, copy its folder somewhere else and
[install the kit](../../sdk#your-first-addon) in it.

## How the folder should look

```
Artist/Album/01 Title.mp3
```

Names come from the folders and files. The addon doesn't read the tags inside the files. It takes
MP3, M4A, AAC, FLAC, WAV, Ogg, Opus and WebM files, and leaves out everything else.

It reads the folder when it starts, so start it again after adding music. Links to other folders
are not followed.

## The key

The link holds a key, made at the first start and kept in `key.txt` beside the program. Whoever has
the link can play your music, so don't share it. For a new key, delete `key.txt` and start again.
The old link then stops working.

Only this computer can reach the addon. To use it from other devices at home, add
`host: '0.0.0.0'` beside `port` in [index.js](index.js).

## How it is made

| File | What it does |
| --- | --- |
| [index.js](index.js) | Says what the addon offers |
| [library.js](library.js) | Reads the folder |
| [matching.js](matching.js) | Finds songs by name |

`npm test` tries the last two with silent files in a folder of its own.
