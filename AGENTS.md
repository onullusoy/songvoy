# TuneFerry

Private Chrome extension prototype for migrating personal playlist metadata.
The default branch is main at https://github.com/onullusoy/tuneferry. There is no live server.

- Keep src/archive.ts and src/transfer.ts independent of platform authorization.
- Use only documented provider endpoints. Never package private credentials or personal exports.
- Use isolated fixtures for writes. Keep real likes opt-in and playlists private.
- npm run typecheck and npm test cover the core. For UI work build first, then npm run test:ui.
- See README.md for packaging, permissions and distribution boundaries.
