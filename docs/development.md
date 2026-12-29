# Developing SongVoy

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

`npm run build` creates a local extension in `dist/extension`, a standalone preview in `dist/web` and a separate store draft. These outputs are for development. Use the dedicated release commands for distribution.

## GitHub Pages

Run `npm run build:pages` and `npm run test:pages` to build and exercise the install-free guide under the project URL. The test serves the exact local files through Playwright interception. Set only a public Web application client ID in `GOOGLE_WEB_CLIENT_ID` in the ignored local environment file. Register the exact JavaScript origin in Google Cloud, without a path. Google Identity Services loads on connection and requests the existing YouTube scope. The access token stays in memory. An unconfigured local build uses the manual guide. Publishing requires a dedicated web client. Chrome identities and credentials never go into the site.

Run `npm run test:apple-web` for the isolated MusicKit browser fixture. Public builds omit Apple authorization and network access. Activation would require Apple developer enrollment and a separate, same-origin token issuer at `/api/apple-developer-token` returning a short-lived, origin-bound developer token as `developerToken`. Never bundle a signing key. The adapter binds writes to one authorization session and requires the tab to remain open. After a reload, check any partial playlists in the library before starting again.

For an approved publication run `npm run publish:pages -- "$(git rev-parse HEAD)"` from clean, up-to-date main. The publisher builds and verifies the guide before pushing only the allowlisted static files to the deployment branch. GitHub Pages serves the root of `gh-pages`. After deployment, run `npm run test:pages -- --live` and compare public assets to the build. Do not publish the entire dist directory.

## Distribution

The default public artifact is the manual Chrome guide from `npm run build:github`. It reads [playlist files](platforms.md) and exports CSV or ZIP locally. Keep the package independent of provider credentials, browser identity and host permissions. The stable guide and automatic beta use separate Chrome identities. The beta shares the registered Chrome ID with the connected development build. Use a separate profile if you already have that build loaded. Each profile and extension ID has its own progress.

Keep the four-step layout and the local sample. Preserve playlist order, repeated entries and separate opt-in for Liked Songs. A manual mark records the user's decision only. Never count it as a verified remote write. Keep search links user-initiated. Do not scrape tabs, reuse cookies or call undocumented APIs.

## Automatic prerelease

Build with `npm run build:automatic`. This requires the registered public Chrome client ID. The build always disables Spotify OAuth. Run `npm run test:automatic` against the exact ZIP and publish only that ZIP and its matching checksum as a prerelease. Disclose the unverified app warning and shared 100-user cap until Google approves the YouTube permission. Do not place OAuth secrets in the repository or release.

## Optional integrations

Use the ignored `.env.local` only for authorized local development. Supply public OAuth client identifiers only. Never package secrets, refresh tokens, cookies or exports.

- **Google** — Enable YouTube Data API v3 and register a Chrome OAuth client for the exact development extension ID printed by `npm run build`. Set `GOOGLE_CHROME_CLIENT_ID` for the connected build. The extension requests YouTube force-ssl for playlist writes and optional ratings. Confirm the intended channel. Use the same token for the full batch.
- **Spotify** — The public release only imports files. For an authorized development client, set `SPOTIFY_CLIENT_ID` and register the URL returned by `chrome.identity.getRedirectURL("spotify")`. See [Spotify PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow). Only read the user's own playlists. Fetch saved songs only on request.
- **Capacity** — Review the [current quota table](https://developers.google.com/youtube/data/determine_quota_cost). Reuse matches within a job. Stop when a limit is reached, preserve progress and resume after reset. Request a [quota review](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits) before wider deployment. Never rotate projects to bypass quotas.

## Testing and recovery

Use disposable profiles and isolated fixtures for automated tests. Keep live account tests separate. Verify a short private list, order and YouTube Music visibility only with permission. Likes and deletion require separate approval.

For a lost creation response, check the selected channel and enter the URL of the matching empty private playlist. Verify membership and order before retrying an interrupted write. Keep uncertain results visible. Never silently recreate a list or assume a like succeeded.

## Future store distribution

Store drafts and GitHub builds are separate. Before releasing an automated build, validate the final extension ID, configure the corresponding OAuth registration, verify Google access and capacity, and test the actual package. Prepare public privacy and support pages and updated screenshots. Store submission and publication are deferred.

## Contributing

Use fictional examples in tests and bug reports. Never attach account exports, tokens, private playlist links or identifiable screenshots. For reproducible issues, include your Chrome version, steps and expected result.
