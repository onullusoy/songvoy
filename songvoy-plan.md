# SongVoy development notes

## Distribution

The default public artifact is the manual Chrome guide from `npm run build:github`. It reads a Spotify ZIP or JSON file locally. Keep the package independent of provider credentials, browser identity and host permissions. The stable guide and automatic beta use separate Chrome identities. The beta shares the registered Chrome ID with the connected development build. Use a separate profile if you already have that build loaded. Each profile and extension ID has its own progress.

Keep the four-step layout and the local sample. Preserve playlist order, repeated entries and separate opt-in for Liked Songs. A manual mark records the user's decision only. Never count it as a verified remote write. Keep search links user-initiated. Do not scrape tabs, reuse cookies or call undocumented APIs.

## Automatic prerelease

Build with `npm run build:automatic`. This requires the registered public Chrome client ID. The build always disables Spotify OAuth. Run `npm run test:automatic` against the exact ZIP and publish only that ZIP and its matching checksum as a prerelease. Keep the testing restriction prominent. Do not place OAuth secrets in the repository or release.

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
