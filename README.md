![SongVoy — Spotify to YouTube Music](docs/songvoy.svg)

### [Open SongVoy in your browser →](https://onullusoy.github.io/songvoy/)

Open your Spotify ZIP or JSON file, or choose **Try sample**. The web guide runs without installation or sign-in. Your archive stays in your browser. You add tracks yourself in YouTube Music. No Spotify Premium required.

## Chrome extensions

| Version | Who can use it | How it works |
| --- | --- | --- |
| **[Automatic beta ↓](https://github.com/onullusoy/songvoy/releases/download/v0.6.0-beta.1/songvoy-automatic.zip)** | Approved Google testers | Matches songs and creates private YouTube playlists after your approval. |
| [Manual guide ↓](https://github.com/onullusoy/songvoy/releases/latest/download/songvoy-chrome.zip) | Everyone | Opens a search for each song. You add tracks yourself and SongVoy saves your place. |

Extract the **extension ZIP** to a folder you can keep. In Chrome 120+, open `chrome://extensions`, enable **Developer mode**, then choose **Load unpacked** and select the folder containing `manifest.json`. Open SongVoy and choose **Try sample** for an offline walkthrough.

## Find the right playlists

Press **/** to search by playlist, track, artist or album. Search respects accents and also works without them. Sort by size or name, or show only selected lists. **Only results** selects all matching playlists across pages, leaving likes and locked lists untouched.

**Preview tracks** shows the order, repeated entries and the number of unique tracks before you connect. Toggle **Repeated only** to see where each copy appears. Searching and previewing your archive happen locally.

## Automatic transfer

Use the [automatic Chrome beta](#chrome-extensions) with an approved Google test account. The web guide and extensions save progress separately.

1. **Import.** Request **Account data** in [Spotify privacy settings](https://www.spotify.com/account/privacy/). Open the **Spotify ZIP** directly in SongVoy, or select the playlist and library JSON files.
2. **Match.** Choose your playlists in gallery or list view. Select **Automatic transfer** and connect Google. Check the destination channel, then click **Match all**. Review uncertain recordings or skip them together.
3. **Approve.** Choose **Review transfer** and check the counts. Tick the approval box and click **Start transfer** to create the playlists. Liked Songs is optional and applies real YouTube likes.

<p align="center">
  <img src="docs/playlists.png" width="340" alt="Selecting three playlists with 26 tracks in the automatic beta">
  <img src="docs/approval.png" width="340" alt="Confirming three private playlists, 26 entries and zero likes before transfer">
</p>

Use **Show tracks** to jump to uncertain matches. Compare versions, channel names, lengths and albums when available. Expand a repeated track to see which lists share your choice. **Undo** and **Redo** cover the last 20 local review edits, including a bulk skip. Use Ctrl+Z or Cmd+Z and add Shift to redo. Changing the playlist selection, switching accounts, reloading or starting a transfer clears this history. Saved choices remain when you reload.

Keep the tab open during transfer. **Pause** cancels a read and lets an in-flight write finish. If YouTube does not confirm a write, check the destination before retrying. If the shared [YouTube quota](https://developers.google.com/youtube/data/determine_quota_cost) runs out, resume in the same Chrome profile after it resets. Only [tracks YouTube recognizes as music](https://support.google.com/youtubemusic/answer/7205933) appear in YouTube Music.

<details>
<summary>Using the manual guide</summary>

After import, choose **Start guide**. **Search music** opens YouTube Music in a new tab. Save the recording there, then return to **Mark done** or **Skip**. Use **Review skipped** to revisit misses. Your marks are local and do not change your account.

</details>

<details>
<summary>Privacy, updates and saved progress</summary>

SongVoy reads your archive locally. The automatic beta sends artist and title searches to YouTube and uses Google authorization for approved changes. The guide opens search links that may appear in browser history. There is no SongVoy server, tracking or audio download.

One job is stored in your Chrome profile. The next launch clears jobs inactive for over 28 days. **Download CSV** saves a local report. **Clear data** removes local progress without undoing changes on YouTube.

To update, replace files in the same folder and click **Reload** in Chrome. Removing the extension deletes its local data. The two versions have separate progress.

</details>

[Release notes and checksums](https://github.com/onullusoy/songvoy/releases) · [Privacy](extension/privacy.html) · [Build and contribute](docs/development.md) · [MIT license](LICENSE)

SongVoy is independent of Spotify, Google and YouTube.
