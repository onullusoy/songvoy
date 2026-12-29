# SongVoy

**Switch platforms. Keep your music.**

SongVoy is a free, open-source Chrome extension for rebuilding Spotify playlists in YouTube Music. Import your Spotify account ZIP or JSON files locally. No Spotify Premium or desktop music app is required.

## Choose a version

**[Automatic beta · Download ZIP](https://github.com/onullusoy/songvoy/releases/download/v0.4.0-beta.1/songvoy-automatic.zip)** — Only approved Google test accounts can connect. SongVoy searches for recordings and adds matched entries to private YouTube playlists after your approval. [Beta notes and checksum](https://github.com/onullusoy/songvoy/releases/tag/v0.4.0-beta.1).

**[Manual guide · Download ZIP](https://github.com/onullusoy/songvoy/releases/latest/download/songvoy-chrome.zip)** — Available to everyone. Open individual search links and save songs yourself. No API access or shared quota. [Stable release](https://github.com/onullusoy/songvoy/releases/latest).

## Install in desktop Chrome

1. Download **songvoy-automatic.zip** for the test group or **songvoy-chrome.zip** for the manual guide. GitHub also offers separate source archives for developers.
2. Extract the extension ZIP to a folder you can keep. The folder should contain `manifest.json`.
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select that folder.
4. Open SongVoy from the Extensions menu. **Try sample** simulates the workflow offline with fictional songs. Choose **Clear data** when you are ready for a real import.

Chrome 120 or later is required. This is a manual installation. To update, replace the files in the same folder and click **Reload** in Chrome. Removing the extension clears its saved work.

## Automatic transfer

1. Request **Account data** in [Spotify privacy settings](https://www.spotify.com/account/privacy/). Use **Import files** to open the Spotify ZIP or playlist and library JSON files. Select your own playlists. **Liked Songs** is off by default. Enabling it proposes real YouTube likes.
2. Choose **Automatic transfer** and **Connect Google** in a Chrome profile signed in to an approved test account. Check the YouTube channel before continuing.
3. Choose **Match all** once. SongVoy searches each distinct song, saves progress and selects confident matches. Choose recordings for uncertain results or use **Skip uncertain** to continue with confirmed matches. Missing tracks and skips appear in the CSV report.
4. Choose **Review transfer**. Confirm the playlist, entry and like counts, then **Start transfer**. SongVoy creates private playlists, adds the songs in order and checks the resulting entries. Keep the tab open. Only [eligible recordings](https://support.google.com/youtubemusic/answer/7205933) appear in YouTube Music.

The beta shares [YouTube API quotas](https://developers.google.com/youtube/data/determine_quota_cost) across testers. A quota error pauses progress. Reopen the same installation after reset and resume. Check YouTube before retrying an unconfirmed write. The beta and manual extension have separate local progress. Do not start a second copy of an existing transfer.

## Manual guide

<p>
  <img src="docs/import.png" width="285" alt="Import your Spotify export or try a sample">
  <img src="docs/guide.png" width="285" alt="Open a YouTube Music search, mark a song done or skip it">
</p>

1. Request **Account data** in [Spotify privacy settings](https://www.spotify.com/account/privacy/). When Spotify provides the export, leave this second ZIP intact.
2. Choose **Import files** and select the Spotify ZIP or your playlist and library JSON files. Select your own playlists. **Liked Songs** is optional and starts unchecked.
3. Choose **Start guide**. Use **Search music** to open the current artist and title in a new YouTube Music tab. Sign in there to save songs. Pick the recording and add it to the indicated playlist. Choose **Private** when creating a playlist. For Liked Songs, like the recording only if you want to.
4. Return to SongVoy and choose **Mark done** or **Skip**. The guide keeps repeated tracks in order. **Undo last** changes your local mark only. **Review skipped** brings skipped entries back at the end.
5. **Download CSV** saves your marks and search links. **Clear data** discards your local session. Neither action changes YouTube Music.

## Privacy

Your archive is parsed locally. SongVoy stores one job in your Chrome profile, including imported metadata and progress. Anyone using the profile can open it. After 28 days of inactivity, the next launch clears the job. Protect exported CSV files like your original archive.

In the manual guide, each search link sends the artist and song title to YouTube Music and can appear in your browser history. The manual package requests no site or identity permissions. The automatic beta uses Chrome Identity and the YouTube Data API. It sends artist and title searches, reads the channel and writes only the playlists, entries and likes you approve. Neither package has a hosted backend, tracking or audio downloads. See the [privacy disclosure](extension/privacy.html) for details, including optional developer integrations.

## Build from source

Use Node.js 22.23+ and npm.

```sh
npm ci
npm run build:github
```

Load `dist/github/extension` unpacked or use `dist/github/songvoy-chrome.zip`. The GitHub build ignores local OAuth settings. To check a downloaded release on Linux, put the ZIP and SHA256SUMS in the same directory and run `sha256sum --check SHA256SUMS`.

### Tests

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run build:github
npm run test:github
npm run build
npm run test:ui
npm run test:package
```

You can set `CHROMIUM` to an extension-capable browser binary. The tests use isolated profiles, synthetic exports and intercepted requests. No live account or credentials are required.

### Optional developer builds

`npm run build` creates a local extension in `dist/extension`, a standalone preview in `dist/web` and a separate store draft. These outputs are for development. Use the dedicated release commands for distribution.

For the automatic beta, set the registered public Chrome OAuth client ID in the ignored local configuration. Run `npm run build:automatic` and `npm run test:automatic`. The output is in `dist/automatic/`. In a configured build, **Automatic transfer** opens the connected flow in the beta and **Manual guide** stays available before any writes. Confirm the channel, review candidate recordings and approve each batch. Automatic transfers create private YouTube playlists. Only [eligible music](https://support.google.com/youtubemusic/answer/7205933) appears in YouTube Music. This integration is subject to Google authorization and [project quotas](https://developers.google.com/youtube/data/determine_quota_cost). See the [development notes](songvoy-plan.md).

## Contributing

Use fictional examples in tests and bug reports. Never attach account exports, tokens, private playlist links or identifiable screenshots. For reproducible issues, include your Chrome version, steps and expected result.

SongVoy is independent of Spotify, Google and YouTube. The code is available under the [MIT license](LICENSE). The release includes the license for fflate.
