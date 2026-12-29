# SongVoy

**Switch platforms. Keep your music.**

SongVoy is a free, open-source Chrome extension that helps you rebuild your Spotify playlists in YouTube Music. Import your Spotify account export, open one search at a time and keep your place across sessions. No Spotify Premium, API keys, SongVoy account or desktop music app required.

**You add each song yourself.** The GitHub release opens a YouTube Music search when you ask. It cannot read your tabs, change playlists, like songs or verify what you added. It makes no YouTube Data API calls and has no shared API quota.

[Download the Chrome ZIP](https://github.com/onullusoy/songvoy/releases/latest/download/songvoy-chrome.zip) · [Release notes and checksums](https://github.com/onullusoy/songvoy/releases/latest) · [MIT license](LICENSE)

<p>
  <img src="docs/import.png" width="285" alt="Import your Spotify export or try a sample">
  <img src="docs/guide.png" width="285" alt="Open a YouTube Music search, mark a song done or skip it">
</p>

## Install in desktop Chrome

1. Download **songvoy-chrome.zip** from [Releases](https://github.com/onullusoy/songvoy/releases/latest). GitHub also offers separate source archives for developers.
2. Extract the extension ZIP to a folder you can keep. The folder should contain `manifest.json`.
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select that folder.
4. Open SongVoy from the Extensions menu. **Try sample** walks through the guide offline with fictional songs. Choose **Clear data** when you are ready for a real import.

Chrome 120 or later is required. This is a manual installation. To update, replace the files in the same folder and click **Reload** in Chrome. Removing the extension clears its saved work.

## Rebuild a playlist

1. Request **Account data** in [Spotify privacy settings](https://www.spotify.com/account/privacy/). When Spotify provides the export, leave this second ZIP intact.
2. Choose **Import files** and select the Spotify ZIP or your playlist and library JSON files. Select your own playlists. **Liked Songs** is optional and starts unchecked.
3. Choose **Start guide**. Use **Search music** to open the current artist and title in a new YouTube Music tab. Sign in there to save songs. Pick the recording and add it to the indicated playlist. Choose **Private** when creating a playlist. For Liked Songs, like the recording only if you want to.
4. Return to SongVoy and choose **Mark done** or **Skip**. The guide keeps repeated tracks in order. **Undo last** changes your local mark only. **Review skipped** brings skipped entries back at the end.
5. **Download CSV** saves your marks and search links. **Clear data** discards your local session. Neither action changes YouTube Music.

## Privacy

Your archive is parsed locally. SongVoy stores one job in your Chrome profile, including imported metadata and progress. Anyone using the profile can open it. After 28 days of inactivity, the next launch clears the job. Protect exported CSV files like your original archive.

Each search link sends the artist and song title to YouTube Music and can appear in your browser history. The extension requests no site or identity permissions. No hosted backend, tracking, audio downloads or automatic writes. See the [privacy disclosure](extension/privacy.html) for details, including optional developer integrations.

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

`npm run build` creates a local extension in `dist/extension`, a standalone preview in `dist/web` and a separate store draft. These outputs are for development. Only distribute the dedicated GitHub build.

The source includes an optional official YouTube Data API integration for authorized testing. In a configured build, **Review matches** opens the connected flow and **Manual guide** stays available before any writes. Confirm the channel, review candidate recordings and approve each batch. Automatic transfers create private YouTube playlists. Only [eligible music](https://support.google.com/youtubemusic/answer/7205933) appears in YouTube Music. This integration is subject to Google authorization and [project quotas](https://developers.google.com/youtube/data/determine_quota_cost). See the [development notes](songvoy-plan.md).

## Contributing

Use fictional examples in tests and bug reports. Never attach account exports, tokens, private playlist links or identifiable screenshots. For reproducible issues, include your Chrome version, steps and expected result.

SongVoy is independent of Spotify, Google and YouTube. The code is available under the [MIT license](LICENSE). The release includes the license for fflate.
