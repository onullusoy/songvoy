# Moving playlists with SongVoy

[Open SongVoy](https://onullusoy.github.io/songvoy/) and choose **Import files**. Select one or more files together. Use **Preview tracks** to check order and duplicates. **Export** downloads one CSV for a single list or a ZIP with one CSV per list. You can reopen either download directly in SongVoy.

**Export** saves a local copy. To create playlists in a connected account, choose the transfer action on the selection screen. Review the destination, recordings and playlist counts before approving any changes.

## Apple Music

- **From Apple Music** · On Mac, select a playlist and use File → Library → Export Playlist. Choose XML or Unicode text. File → Library → Export Library also works for XML. SongVoy follows track references in playlist order, including repeats. Missing recordings, podcasts and tracks without a title or artist are skipped. [Apple export instructions](https://support.apple.com/guide/music/mus27cd5060f/mac)
- **To Apple Music** · Direct MusicKit access is disabled in public builds. CSV downloads are for local use.

## YouTube Music

- **From YouTube Music** · Select **Import from account** in the web app, then **Connect YouTube**. This reads playlists owned by the connected channel. For offline import, in [Google Takeout](https://takeout.google.com/), select YouTube and YouTube Music and include playlists and music library songs. Import the ZIP or select the playlist and library CSVs together. SongVoy matches the [playlist video IDs and library metadata](https://developers.google.com/data-portability/schema-reference/youtube) locally. The library appears as a separate list. Deselect it if you only want the playlists.
- **Missing details** · Entries without a matching title and artist keep their original video link. Open them from the guide, or export the CSV, fill in the missing fields and reopen it. Automatic transfer looks up existing YouTube video IDs first. Review any uncertain results.
- **To YouTube Music** · Start the guide to add songs yourself. For automatic transfer, use the [web beta](https://onullusoy.github.io/songvoy/) or [automatic Chrome beta](../README.md#chrome-extensions) to match and create private YouTube playlists after review. Google may show an unverified app warning. Both versions share a limit of 100 Google users until verification.

## Deezer and TIDAL

Open an existing CSV with title and artist columns. You can export the selection as CSV or ZIP. There is no direct account connection for these services.

## Spotify

Request Account data in [Spotify privacy settings](https://www.spotify.com/account/privacy/). Import the ZIP or select the playlist and saved library JSON files. Liked Songs starts unchecked. Exporting it saves a regular playlist file and never applies ratings.

## File details

- Use UTF-8 or UTF-16 with a byte order mark. Tables use English column names. A comma, tab, semicolon or pipe can separate columns. A minimal CSV looks like this.

  ```csv
  title,artist,album,playlist
  Sundown,Pearl Current,Coast,Pacific Drive
  "Over the Bay, Live",Pearl Current,Coast,Pacific Drive
  ```

- A playlist column groups tracks within a table. Without one the filename supplies the name. Optional fields include album, ISRC, duration in milliseconds and YouTube video ID. SongVoy protects formula-like values with an apostrophe and reverses the escape on reimport.
- Select up to 100 files totaling 256 MiB. A ZIP can contain up to 4,096 entries. SongVoy reads up to 100 matching data files, 16 MiB each and 48 MiB combined. Very large libraries may also hit the 250,000-item limit. For larger Takeout archives, extract just the playlist and library CSVs first.
- ZIP detection looks for Spotify account JSON, Takeout files such as `playlists/Drive-videos.csv` and `music-library-songs.csv`, and CSVs inside a SongVoy export. Open other CSVs individually. SongVoy exports metadata only. It does not copy audio, account access, ratings, match decisions or progress.
