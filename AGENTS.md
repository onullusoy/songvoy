# SongVoy

Open-source Chrome extension for rebuilding personal playlists.
Git flow: pr
The default branch is main at https://github.com/onullusoy/songvoy. GitHub Pages serves the static web guide from the gh-pages branch at https://onullusoy.github.io/songvoy/. There is no backend.

- Keep src/archive.ts and src/transfer.ts independent of platform authorization.
- Use only documented provider endpoints. Never package private credentials or personal exports.
- Use isolated fixtures for writes. Keep real likes opt-in and playlists private.
- npm run typecheck and npm test cover the core. For UI work build first, then npm run test:ui.
- For stable GitHub releases run npm run build:github and npm run test:github. For an approved automatic prerelease use npm run build:automatic and npm run test:automatic. Distribute only the matching ZIP and checksums.
- See README.md for packaging, permissions and distribution boundaries.
