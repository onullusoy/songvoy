# SongVoy implementation brief

**Switch platforms. Keep your music.**

## Current status

ZIP/JSON import is the primary workflow. Spotify Web API access is blocked for the current account. The direct import requirements below apply only to an authorized build. See README.md for the current distribution and TODO.md for open work.

## Original implementation brief

Implement this plan in the existing **SongVoy** repository. Begin with the Chrome extension. Keep file import and the offline sample working. Continue through integration, verification and a private Git push. Deliver the working test package and a concise Turkish handoff. Keep the product interface and code in English.

- Open `/home/onul-asus/Projects/songvoy`. The private remote is [onullusoy/songvoy](https://github.com/onullusoy/songvoy), branch `main`. On another machine use the latest private checkout. The starting prototype is [c733a3f](https://github.com/onullusoy/songvoy/commit/c733a3f). Preserve later changes.
- Read `AGENTS.md`, check Git status and the active work section of `TODO.md`, then read `README.md`. Follow the owner's workstation rules. Use the existing repository, toolchain and Google project. Keep `TODO.md` as the single task tracker.
- This brief makes **SV-003** the first implementation priority. Build and verify the complete local flow even if provider registration or a live test is pending. State exactly which external steps remain.
- The owner will decide when to publish. Keep GitHub private, keep Google in testing and leave the Chrome Web Store submission, billing and public release for separate approval.

## Product decisions

A person changing music services should be able to move their own playlists and optionally their liked songs without requesting a data export, installing Python, creating a SongVoy account or supplying API keys. Start with Spotify → YouTube Music. Copy playlist metadata and associations. Leave the source untouched. Never download or redistribute audio.

The owner chose **design A**. Retain the compact four-step boarding-pass layout, cream paper, navy typography, coral action, wave mark, dashed ticket divider, visible progress and dark theme in `extension/app.css`. Keep the slogan above. The extension opens a full tab. Support keyboard navigation and narrow screens. Keep one primary action per step. No paid plans, ads, analytics, hosted backend, owner server or runtime AI dependency.

### What the prototype already does

| File | Reuse |
| --- | --- |
| `src/archive.ts` | Bounded local ZIP/JSON import, Spotify playlist and library parsing, shared Track and Collection types |
| `src/app.ts`, `extension/` | Four steps, offline sample, selection, match review, explicit transfer confirmation, pause and recovery |
| `src/transfer.ts` | Provider-independent destination interface, conservative suggestions, channel guard, per-list cursors and uncertain write handling |
| `src/youtube.ts` | Official YouTube Data API v3 search, private playlists, insertion and personal ratings |
| `src/storage.ts` | IndexedDB checkpoint for one local job, expiry on reopen after 28 inactive days |
| `scripts/build.mjs`, `scripts/check-ui.mjs` | Chrome MV3 build, ZIP, local web preview and isolated Chromium checks |

The previous personal migration used a connected Spotify tool and a signed-in browser. The packaged extension has neither that tool nor automatic access to those sessions. Its initial 12 tests and simulated browser flow passed. Real OAuth and remote writes from the extension remain unverified. The web build currently supports local import and simulation. No desktop installer exists.

## Phase 1 — Connect Spotify

1. **Check provider access first.** Determine whether a SongVoy app already exists in Spotify for Developers. The owner previously approved Google test setup and a private repository. Confirm any still-unapproved Spotify registration, terms or account changes before making them. If configuration is unavailable, ship the local test build with a clear setup state and exercise the connected path with simulated accounts.
2. **Use the existing browser sign-in where Spotify allows it.** A user click on **Connect Spotify** starts [Authorization Code with PKCE](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-pkce-flow). Spotify handles sign-in and first-time permission. An active session may skip password entry. Never promise silent first access. Use [Chrome Identity](https://developer.chrome.com/docs/extensions/reference/api/identity) with `launchWebAuthFlow` and `getRedirectURL("spotify")`. Register the [exact callback](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri) for the loaded extension ID. Use S256, one-time state and verifier, validate the entire callback origin and path, and discard pending authorization data on success, cancellation or error.
3. **Keep OAuth platform-specific.** Introduce a Spotify source adapter and inject the authorization function. Request only necessary read scopes, starting with `playlist-read-private` and `user-library-read`. Check the current endpoint requirements. Bundle only the public Spotify client ID, for example via `SPOTIFY_CLIENT_ID`. Allow only required provider origins. Keep tokens out of logs, exports and durable job records. Reauthorize safely after expiry. Reject an account change during a resumed import. Do not scrape tabs, read cookies or use undocumented endpoints.
4. **Read the whole library across pages.** Load [the current profile](https://developer.spotify.com/personal/documentation/web-api/reference/get-current-users-profile) and [all playlists](https://developer.spotify.com/personal/documentation/web-api/reference/get-a-list-of-current-users-playlists). Distinguish owned lists using playlist owner ID and the user's corresponding Spotify ID. Use the documented account identifier for account continuity. Exclude followed, editorial and other people's lists from this first release. Fetch [playlist items](https://developer.spotify.com/personal/documentation/web-api/reference/get-playlists-items) for selected playlists and [saved tracks](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-tracks) only when selected. Keep source IDs, ordering and duplicates. Count unavailable, local, unsupported and malformed entries separately. Handle cancellation, partial pages, expired access and rate limiting with bounded retries respecting Retry-After.
5. **Keep the alternative paths.** Step 1 offers **Connect Spotify**, **Import files** and **Try sample**. Once connected, show the selected account and allow disconnect. Step 2 lists playlists, sizes and a distinct opt-in for Liked Songs. Selecting all ordinary playlists must leave likes unchanged. Keep archive imports functional without a Spotify client ID. Normalize both sources into the same model and preserve existing local jobs when evolving that model.

## Phase 2 — Useful transfers at real library sizes

- Step 3 connects Google, displays the destination channel and explains what goes to YouTube before searches begin. Retain the existing Google Cloud project, displayed as SongVoy with the original immutable ID `mixferry-app-261229`. YouTube Data API v3 was enabled with billing off. The Chrome OAuth client is in testing with one authorized account. The ignored local `.env.local` supplies `GOOGLE_CHROME_CLIENT_ID`. Check the extension ID against `extension/public-key.txt` and the registered OAuth client before changing either.
- Separate a unique song lookup from the ordered occurrences in each list. Prefer stable Spotify track IDs. Preserve repeats in playlists and deduplicate ratings by YouTube video ID. Keep remix, live, acoustic and sped-up variants distinct. Use artist, title, version, album and duration when available. Rank candidates conservatively. Let users change or skip uncertain matches. Never silently accept the first result.
- **Remove the all-searches-complete bottleneck.** Today `src/app.ts` searches in batches of 20 and blocks transfer until every selected track has been searched. Let the user transfer fully reviewed playlists while others wait. Persist decisions, quotas encountered, source identifiers, destination IDs and progress. Do not resume a write against a different channel or mutate completed lists when selections change. Preserve the order of pending lists. Show waiting, unmatched, skipped, rejected and completed counts separately.
- Step 4 summarizes private playlists, skipped entries and the exact number of real YouTube likes. Require explicit approval before writing. Leave likes off by default. Keep the existing safeguards against duplicate writes after a lost response. Allow pause, resume, retry, skip and recovery of a previously created private playlist. Verify destination membership and order where supported. Distinguish an API success from confirmed YouTube Music visibility. Provide a local downloadable report with safely escaped CSV fields and links for unresolved items.

### Capacity and distribution constraints

Check the live documentation and project quotas before promising scale. [Spotify Personal access](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers) requires Premium for the app owner and currently allows the owner plus five added users. Public direct access needs Business eligibility and approval. Respect [Spotify's transfer policy](https://developer.spotify.com/personal/documentation/policy). File import stays available independently.

The [YouTube default quota](https://developers.google.com/youtube/data/determine_quota_cost) is shared across installations. It currently allows 100 searches per day and 10,000 daily units for general operations. Playlist creation, each playlist insertion and each rating cost 50 units each. A cold library with 2,300 distinct queries would take at least 23 daily search allocations at one query per song. Show the estimated workload before starting. Avoid duplicate searches and uncontrolled retries. Seek [quota review](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits) before wider distribution. Never bypass limits using extra projects. Only [music recognized by YouTube](https://support.google.com/youtubemusic/answer/7205933) appears in YouTube Music.

## Verification and delivery

Use synthetic fixtures for normal development. Keep all personal music exports, account identifiers, credentials and screenshots of real libraries out of Git. The new implementation should demonstrate the following.

- A fresh install can start from OAuth, ZIP/JSON or a sample. A signed-in Spotify user can consent without handling credentials inside SongVoy. Cancellation and missing configuration have clear recovery paths.
- A simulated library with 65 owned playlists, 800 saved tracks and roughly 2,300 unique songs exercises pagination, duplicates, partial results, same-name playlists, Turkish characters and alternate versions. No network calls go to real accounts in automated tests.
- A quota stop midway through the second playlist leaves the first transferable. Reloading preserves progress and selections. Test stale state, wrong account/channel, 401, 403, 429, network loss after a write, a rejected track and two open tabs. Confirm no write happens before approval.
- Exercise the built extension at narrow and desktop widths in light and dark modes. Confirm the standalone web preview and file fallback still work. Run the affected checks from the repository root with Node.js 22.23+ and npm.

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run test:ui
git diff --check
```

If needed, set `CHROMIUM` to an installed extension-capable browser binary. For an authorized live pilot, use a small dedicated playlist, verify the Google channel, private visibility, order and YouTube Music appearance. Obtain separate explicit permission before testing real likes or deleting anything. Never repeat the owner's personal migration as a test.

Update the existing README and TODO, record remaining blockers, commit and push to the private remote, and verify the remote revision. Return the commit, package location `dist/songvoy.zip`, unpacked folder `dist/extension`, preview `dist/web`, and precise evidence for simulated versus live behavior.

## Later releases

After the Chrome pilot, prepare the store ID and OAuth registrations, privacy disclosures, provider approvals and quota review. Keep business logic portable. For the web release, replace the Chrome identity adapter with browser OAuth on an approved origin. For Windows, macOS and Linux, reuse the same engine with an OS browser sign-in and platform-specific packaging. Evaluate signing and distribution before choosing a desktop wrapper. These are future milestones, separate from the first Chrome delivery.
