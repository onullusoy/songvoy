# TuneFerry

**Category** · Tools
**Language** · English
**Summary** · Move your own Spotify playlists to private YouTube playlists. Review matches and choose whether to transfer likes.

## Description

Switch platforms. Keep your music.

Bring your own playlists to YouTube in four steps.

1. Choose a Spotify account ZIP or playlist and library JSON files. Try the offline sample to see the whole process first.
2. Select your playlists. Liked Songs starts off and stays separate from Select all.
3. Connect Google, check your YouTube channel and review suggested videos. Change a match or skip it. Transfer ready playlists while the others wait.
4. Check the number of playlists, entries and likes. Approve to create private playlists and apply the likes you selected.

Your original library stays untouched. TuneFerry copies metadata and playlist entries. It never downloads audio. Only videos YouTube recognizes as music appear in YouTube Music.

Searches send song titles and artists to YouTube. Keep the tab open during transfer. If a quota limit interrupts your work, return to the same browser profile to continue. Download a CSV report to follow up on missing songs.

TuneFerry is independent of Spotify and YouTube. This pilot requires access to the Google test project for YouTube features. The sample and file reader work without sign-in.

## Single purpose

Copy a user's chosen music library metadata to reviewed private YouTube playlists and optional YouTube likes.

## Permission explanations

- **identity** — Chrome obtains Google authorization for the selected channel. A Spotify-enabled build also opens Spotify's consent flow with Chrome Identity.
- **https://youtube.googleapis.com/** — Check the channel, find and inspect videos, create and verify private playlists, insert tracks and submit approved ratings. The YouTube force-ssl scope supports these writes. TuneFerry never deletes playlists or videos.
- **Only in Spotify-enabled packages** — https://accounts.spotify.com/ exchanges a one-time authorization code using PKCE. https://api.spotify.com/ reads the profile, playlist index, selected owned playlists and optional saved songs.
- **Remote code** — None. All executable code ships in the extension. Provider responses are data.

## Dashboard data disclosures

Report account identifiers and display names, authorization data and user content (playlists, song metadata, selected videos and ratings). Data is used only for the user-requested transfer. The browser handles Google authentication. Spotify access is in memory only. Progress is local. No ads, tracking, data brokerage, sale or credit evaluation. Use the public HTTPS copy of the bundled privacy page when the listing is approved for publication.

## Reviewer instructions

Open the toolbar action and choose Try sample. Select a playlist, open Review matches, change a selection, then choose Review transfer. The checkbox enables Simulate transfer. The sample makes no provider requests. For connected testing arrange an authorized test account through the provider's test-user process. Never include credentials in a submission. Do not approve real likes for a smoke test.
