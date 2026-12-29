# TuneFerry

Switch platforms. Keep your music.

TuneFerry is a Chrome Manifest V3 prototype. It reads a Spotify account export on your device, finds candidates using the YouTube Data API, and lets you create private playlists and optionally like videos on the channel you confirm. Only items YouTube recognizes as music appear in YouTube Music. This is a private test build.

## Try it

1. Open `chrome://extensions` in desktop Chrome. Enable Developer mode, select **Load unpacked**, and choose the extracted extension directory containing `manifest.json`.
2. Open TuneFerry from the Extensions menu. **Try a sample** simulates the entire workflow offline.
3. For an actual transfer, request **Account data** from [Spotify](https://www.spotify.com/account/privacy/). Load the ZIP or the playlist and library JSON files. TuneFerry requires no Spotify sign-in.
4. Choose playlists that belong to you. Liked Songs starts unchecked. Select **Review matches**, then **Connect Google** using the authorized Chrome test account. Confirm the channel shown.
5. Search in batches of 20. Review candidates, including any suggested selections. Ambiguous results default to Skip. The app searches music-category YouTube videos, so verify recordings and versions before confirming.
6. Review counts and approve the changes. Likes apply to your YouTube account. Keep the tab open. If interrupted, return to the same browser profile. Check YouTube before retrying an uncertain operation.

Start with a short playlist. The [default project quota](https://developers.google.com/youtube/data/determine_quota_cost) is shared by all installations. It allows 100 search calls daily and 10,000 units for other operations. Each playlist creation and playlist entry costs 50 units. The app stops on quota errors and saves progress. Starting over creates new lists.

## Development

Use Node.js 22.23 or newer and npm. Run `npm ci`, then `npm run build`. The output is `dist/extension`, `dist/tuneferry.zip`, and an offline preview in `dist/web`. No backend or database server is needed.

For a Google-enabled build, enable YouTube Data API v3 and configure a Chrome extension OAuth client with the ID from the unpacked extension. Allow your test account. Set `GOOGLE_CHROME_CLIENT_ID` in an ignored `.env.local` file before building. This public identifier is visible in the manifest. Never supply a client secret, cookies, or service credentials. Without the client ID only local import and the simulation are available.

Run `npm run typecheck` and `npm test`. For browser tests install Chromium using `npx playwright install chromium` or point `CHROMIUM` to an extension-capable binary. Run `npm run test:ui` after building. Browser tests use an isolated profile, fictional inputs and mocked identity and API calls.

## Data handling

The original archive stays local. The selected Spotify title and artist go to YouTube when searching. The extension sends the playlist names, video IDs and approved actions directly to Google. Chrome manages OAuth credentials. No password collection, telemetry, browser history or cookie access. Imported data, matches and progress are stored in IndexedDB. Clear local data deletes the current job and clears cached extension authorization. It does not undo remote actions or revoke [Google account access](https://myaccount.google.com/permissions). Old jobs expire on reopening after 28 days of inactivity.

## Portability

The importer and transfer engine are independent of Chrome. The YouTube adapter accepts an authorization function. The web preview supports local import and sample mode. Web and desktop releases need their own OAuth configuration and packaging. The development public key fixes the unpacked test ID. Check the store-assigned ID, OAuth verification, privacy disclosure, quotas and distribution requirements before publishing.
