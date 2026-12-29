# Moving playlists with SongVoy

[Open SongVoy](https://onullusoy.github.io/songvoy/) and choose **Import files**. Select one or more files together. Use **Preview tracks** to check order and duplicates. **Export** downloads one CSV for a single list or a ZIP with one CSV per list. You can reopen either download directly in SongVoy.

The destination menu shows where to take the file. The CSV is the same for each destination. SongVoy never sends it to another service. The linked Soundiiz instructions describe a separate service that may require an account, access to a music library or a paid plan. Unzip multiple lists before using them there. Check the matched songs and privacy settings before saving.

## Apple Music

- **From Apple Music** · On Mac, select a playlist and use File → Library → Export Playlist. Choose XML or Unicode text. File → Library → Export Library also works for XML. SongVoy follows track references in playlist order, including repeats. Missing recordings, podcasts and tracks without a title or artist are skipped. [Apple export instructions](https://support.apple.com/guide/music/mus27cd5060f/mac)
- **To Apple Music** · Choose Apple Music in **Export**, download the CSV and follow the [Apple Music CSV instructions](https://soundiiz.com/tutorial/import-excel-to-apple-music). This matches catalog entries through Soundiiz. The CSV is not an Apple library XML backup.

## YouTube Music

- **From YouTube Music** · In [Google Takeout](https://takeout.google.com/), select YouTube and YouTube Music and include playlists and music library songs. Import the ZIP or select the playlist and library CSVs together. SongVoy matches the [playlist video IDs and library metadata](https://developers.google.com/data-portability/schema-reference/youtube) locally. The library appears as a separate list. Deselect it if you only want the playlists.
- **Missing details** · Entries without a matching title and artist keep their original video link. Open them from the guide, or export the CSV, fill in the missing fields and reopen it. Automatic matching requires title and artist on every selected entry.
- **To YouTube Music** · Start the guide to add songs yourself. Approved Google testers can use the [automatic Chrome beta](../README.md#chrome-extensions) to match and create private YouTube playlists after review. Another option is a [CSV import through Soundiiz](https://soundiiz.com/tutorial/import-excel-to-youtube-music).

## Deezer

- **From Deezer** · Open a playlist CSV with title and artist columns. If you need a file, see [export from Deezer through Soundiiz](https://soundiiz.com/tutorial/export-deezer-to-excel).
- **To Deezer** · Choose Deezer in **Export**. Follow the [Deezer CSV instructions](https://soundiiz.com/tutorial/import-excel-to-deezer) to match each file in Soundiiz.

## TIDAL

- **From TIDAL** · Open a playlist CSV with title and artist columns. See [export from TIDAL through Soundiiz](https://soundiiz.com/tutorial/export-tidal-to-excel).
- **To TIDAL** · Choose TIDAL in **Export** and follow the [TIDAL CSV instructions](https://soundiiz.com/tutorial/import-excel-to-tidal). For a direct transfer outside SongVoy, [TIDAL also offers a transfer partner](https://support.tidal.com/hc/en-us/articles/360004689717-Import-playlists).

## Spotify

Request Account data in [Spotify privacy settings](https://www.spotify.com/account/privacy/). Import the ZIP or select the playlist and saved library JSON files. Liked Songs starts unchecked. Exporting it saves a regular playlist file and never applies ratings.

## File details

- Use UTF-8 or UTF-16 with a byte order mark. Tables use English column names. A comma, tab, semicolon or pipe can separate columns. A minimal CSV looks like this.

  ```csv
  title,artist,album,playlist
  Sundown,Pearl Current,Coast,Pacific Drive
  "Over the Bay, Live",Pearl Current,Coast,Pacific Drive
  ```

- A playlist column groups tracks within a table. Without one the filename supplies the name. Optional fields include album, ISRC, duration in milliseconds and YouTube video ID. The [Soundiiz column guide](https://support.soundiiz.com/hc/en-us/articles/360010006793-What-is-the-CSV-format-to-import-playlists-and-favorites) describes the matching fields. SongVoy protects formula-like values with an apostrophe and reverses the escape on reimport.
- Select up to 100 files totaling 256 MiB. A ZIP can contain up to 4,096 entries. SongVoy reads up to 100 matching data files, 16 MiB each and 48 MiB combined. Very large libraries may also hit the 250,000-item limit. For larger Takeout archives, extract just the playlist and library CSVs first.
- ZIP detection looks for Spotify account JSON, Takeout files such as `playlists/Drive-videos.csv` and `music-library-songs.csv`, and CSVs inside a SongVoy export. Open other CSVs individually. SongVoy exports metadata only. It does not copy audio, account access, ratings, match decisions or progress.
