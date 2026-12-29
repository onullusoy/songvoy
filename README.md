# TuneFerry

**Switch platforms. Keep your music.**

A private Chrome Manifest V3 pilot for copying your own Spotify playlists to YouTube. No audio downloads, hosted server, analytics, ads or TuneFerry account. Only [content YouTube recognizes as music](https://support.google.com/youtubemusic/answer/7205933) appears in YouTube Music.

## Try it

1. Extract `dist/tuneferry.zip` or use `dist/extension`. Open `chrome://extensions` in desktop Chrome, enable Developer mode and choose **Load unpacked**. Select the directory containing the manifest. The toolbar action opens a full tab.
2. Request **Account data** in [Spotify privacy settings](https://www.spotify.com/account/privacy/). Use **Import files** to open the ZIP as delivered or select the playlist and library JSON files together. No Spotify Premium subscription or Spotify sign-in inside TuneFerry is required. **Try sample** simulates all steps offline.
3. Choose only your own playlists. Liked Songs starts off and stays separate from Select all. Selecting it proposes actual YouTube likes.
4. Choose **Review matches**, then **Connect Google**. Check the displayed channel and workload before searching. Search up to 20 unique songs per batch. Inspect suggested recordings. Choose a video or skip each uncertain result. Entries without results are reported separately.
5. **Review transfer** includes fully reviewed lists. Check the new playlists, entries and likes. Approve the batch explicitly. All newly created playlists are private. Transfer ready lists while others wait, then continue review. Duplicate playlist entries retain their order. Ratings are deduplicated by video ID.
6. Keep the tab open. Pause between writes or return to the same browser profile. A second tab cannot run the job. Started lists and shared decisions are locked. If a response was lost, inspect YouTube before retrying. To recover a playlist creation, enter the URL of the empty private playlist on the original channel with the same title. If verification fails, recheck or leave that list alone and skip its remainder. Verification checks YouTube membership and order, not YouTube Music availability.
7. **Download CSV** saves a local report including unresolved items and lookup links. Protect the file like your original export. **Clear data** removes progress. It does not undo remote actions. Starting over may create duplicates.

## Build and verification

Use Node.js 22.23+ and npm. No API credentials are needed to run tests.

```sh
npm ci
npm run typecheck
npm test
npm run build
# Install an extension-capable browser once, or set CHROMIUM to its binary.
npx playwright install chromium
npm run test:ui
npm run test:package
git diff --check
```

The UI tests use disposable profiles and fictional inputs. The connected flow uses a separate build under `artifacts/fixture`, mocked identity and intercepted provider requests. Never distribute it. Test coverage includes a 65-playlist library with 800 saved tracks and 2,300 unique songs, same-name playlists, quota interruption, reload, two tabs, approval, ordered writes and CSV export. No live OAuth or personal migration is part of the test suite.

| Output | Use |
| --- | --- |
| `dist/extension/`, `dist/tuneferry.zip` | Unpacked Chrome pilot with the development public key |
| `dist/web/index.html` | Local file import and offline simulation only |
| `dist/tuneferry-store.zip` | Draft upload with root manifest, icons and no development key |
| `dist/store/` | Four 1280 × 800 screenshots, 440 × 280 promo, icon, listing, privacy HTML and CSS after UI and package checks |
| `dist/SHA256SUMS` | Checksums for both ZIPs after package checks |

## Provider setup for maintainers

Set only public OAuth client identifiers in ignored `.env.local` before building. Never bundle secrets, refresh tokens, cookies, account exports or real-library screenshots. Missing configuration disables the corresponding integration and removes its hosts. Users never enter API keys.

- **Spotify** — TuneFerry is registered on the Personal tier. The dashboard reports Web API access is blocked without Premium. Leave `SPOTIFY_CLIENT_ID` unset for the pilot and store draft. This excludes the Spotify authorization and API adapters and their host permissions. The registered unpacked callback is `https://bbblfhbmiagjhifglgckddiejejbkoge.chromiumapp.org/spotify`. In a build with an authorized Spotify client, [Chrome Identity](https://developer.chrome.com/docs/extensions/reference/api/identity) opens [Authorization Code with PKCE](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-pkce-flow). The [read scopes](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes) are `playlist-read-private`, `playlist-read-collaborative` to include owned collaborative lists and `user-library-read` for optional saved songs. Saved tracks are fetched only on selection. A fresh grant after expiry must match the original immutable account ID. The [transfer policy](https://developer.spotify.com/personal/documentation/policy) limits use to personal data and the user's own playlists.
- **Google** — Keep the existing TuneFerry project `mixferry-app-261229` in testing. YouTube Data API v3 must be enabled. Set `GOOGLE_CHROME_CLIENT_ID` to the Chrome OAuth client for the exact extension ID. The development public key fixes that ID at `bbblfhbmiagjhifglgckddiejejbkoge`. Add only authorized test users. The extension requests the YouTube force-ssl scope for playlist writes and optional ratings. The same access token is bound to the verified channel for a batch.
- **Capacity** — The project's daily limits are 100 search calls and 10,000 general units shared by all installations. [Each playlist creation, insertion and rating costs 50 units](https://developers.google.com/youtube/data/determine_quota_cost). Reads consume additional units. A cold library of 2,300 songs needs at least 23 daily search allocations. A quota error stops automatic work. Never use extra projects to bypass quotas.

## Privacy and release boundary

Read the [bundled privacy disclosure](extension/privacy.html) and [listing copy](store/listing.md). One local job is saved in IndexedDB. New saves use AES-GCM with a non-exportable key in the same profile. This does not isolate a job from other users of that profile. Legacy jobs retain their decisions. Jobs expire on opening after 28 inactive days. The source and transfer engine are independent of Chrome authorization. Desktop packaging and browser OAuth for the standalone preview are future work.

The upload ZIP is for a **draft**. It is not a verified production OAuth build. Preserve the private repository, testing status and billing settings. Do not upload, publish or change registrations without separate authorization.

1. For a live pilot, confirm the registered development ID and approved accounts. Use a short dedicated playlist only with explicit write permission. Check privacy, order and YouTube Music visibility. Real likes and deletion require separate permission.
2. After permission for a draft upload, obtain the store ID. Register the matching Google Chrome OAuth client before rebuilding. File import needs no Spotify callback. An unpacked client cannot be assumed to work under the store ID. Test the final package with the registered identity.
3. [Spotify Personal](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers) requires Premium for the owner and permits up to five additional users. Keep file import for distribution. A future release with public direct access would require Business approval. Complete Google OAuth verification and [quota review](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits) before wider distribution.
4. Host the privacy page and CSS at an approved public HTTPS URL. Complete [Chrome Web Store disclosures](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) and provide reviewer access, support contact and [listing images](https://developer.chrome.com/docs/webstore/images). Regenerate screenshots and adjust the listing for the integrations in the final build. Submission and release remain separate owner decisions.
