# Running your own copy

How to make the lists yourself, and how to put them online. To only use Melometa, you need none of this.

Run every command in the folder `melometa`.

## Run it

You need Python 3.12 or newer and nothing else. The tests need no network:

```
python -m unittest --buffer
```

The daily run needs three files in the folder `work`. Get them from this repository's release named
in `melometa_lists/data/song_files.json`, or make them with [the rebuild](#the-rebuild).

```
python -m melometa_lists.daily --songs work --out public
```

It sends about 21 requests to ListenBrainz and 9 to Wikidata, at most one a second to each, and takes
about two minutes.
Set `MELOMETA_CONTACT` to a web page about your copy of the project. It is sent along with every
request, because the services want to know whom to reach. The default is `https://example.com`.

To make the folder from lists you already have, without any request:

```
python -m melometa_lists.assemble --daily lists/daily.json --songs work/songs.bin --out public
```

### When something goes wrong

A failed or odd-looking run changes nothing: the folder keeps the lists it had, the reason is
printed and the exit code is not zero. The run stops when

- a service gives no usable answer after six tries over about six minutes;
- a list is much shorter than usual, an id, date or cover number is not valid, or fewer than eight
  genres are long enough;
- the song list is damaged or holds fewer than 100,000 songs;
- there are over 10% fewer countries than in the lists the folder already has, or the daily file or
  song list is less than half as large (`--accept-drop` allows this once);
- a file is larger than 25 MB, or there are more than 20,000 files.

ListenBrainz sometimes answers with a page that checks for a real browser. This project does not try
to get around that. It waits, and leaves the old lists in place if the page keeps coming.

## The rebuild

The song list changes slowly, so it is made by hand every few months from the statistics export
that ListenBrainz publishes twice a month:

1. Download `listenbrainz-statistics-dump-<date>.tar.zst` (about 20 GB) from the newest folder in
   <https://data.metabrainz.org/pub/musicbrainz/listenbrainz/fullexport/>.
2. Run the rebuild. Reading `.zst` needs Python 3.14:

   ```
   python -m melometa_lists.rebuild --export listenbrainz-statistics-dump-<date>.tar.zst --release songs-<date>
   ```

   With an older Python, unpack on the way with the `zstd` program:

   ```
   zstd -dc listenbrainz-statistics-dump-<date>.tar.zst | python -m melometa_lists.rebuild --export - --release songs-<date>
   ```

   Counting takes several gigabytes of memory. Asking for the home areas of about 70,000 artists
   takes at least another 13 minutes and carries on where it stopped if you start it again without
   `--export`.
3. Put the three files on a GitHub release with that name, then commit the changed
   `melometa_lists/data/song_files.json`:

   ```
   gh release create songs-<date> work/daily-songs.tsv.xz work/songs.bin work/song-years.json --title songs-<date> --notes "Counted songs"
   ```

`song_files.json` holds the SHA-256 of each file, and the daily run refuses any other file. A
release costs nothing and keeps large files out of the Git history. `daily-songs.tsv.xz` holds only
the songs the daily run reads: 20 MB instead of the 136 MB of all counted songs.

## Host it

`.github/workflows/daily.yml` makes the lists every day on GitHub Actions and puts them on
Cloudflare Workers as static files. On the free plan Cloudflare takes
[20,000 files of up to 25 MiB each](https://developers.cloudflare.com/workers/platform/limits/), and
[requests to static files are free](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
This project makes about 75 files, or 150 with those of the day before.

The address of the site is made from `name` in `wrangler.jsonc`. Players hold that address, so choose the
name once and keep it.

1. Create a Cloudflare account. Note its account id, and create an API token with the template
   "Edit Cloudflare Workers", limited to that account.
2. In the GitHub repository, under Settings, Secrets and variables, Actions, add the secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and the variable `CONTACT_URL` with the
   address of the repository.
3. Create the release with the files of the rebuild, as shown above.
4. Start the workflow "Daily lists" by hand. Nothing goes online yet; check that it succeeds.
5. Add the variable `PUBLISH` with the value `yes` and start it again. The log shows the address of
   the site.
6. Add the variable `SITE_URL` with that address, without a slash at the end. From then on, each run
   compares its lists with the ones online. Leave it out only for the very first upload.

To accept a real drop in countries or size, start the workflow by hand and tick "Accept far fewer
countries".

### Failed runs and pauses

- **A failed run** uploads nothing, so the lists online stay as they are. GitHub
  [notifies](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)
  the person who created the schedule or last changed it, if that person has notifications for
  Actions turned on in the GitHub settings. Check that setting once.
- **The 60-day pause.** GitHub
  [turns schedules off](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
  in public repositories after 60 days without activity. It does not say exactly what counts as
  activity and offers no supported way to opt out. The job `schedule-reminder` therefore fails, and
  so notifies you, once the last commit is 50 days old. The lists are still made and uploaded that
  day. Push any commit to stop the reminder. If the schedule was turned off, turn it on again on the
  Actions page, or push a commit that changes its `cron` line.
