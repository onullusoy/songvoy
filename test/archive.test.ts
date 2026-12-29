import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, zipSync } from "fflate";
import { importSpotify } from "../src/archive.ts";

function jsonFile(name: string, value: unknown): File {
  return new File([JSON.stringify(value)], name, { type: "application/json" });
}

function zipFile(entries: Record<string, unknown>): File {
  const files = Object.fromEntries(
    Object.entries(entries).map(([name, value]) => [
      name,
      strToU8(JSON.stringify(value)),
    ]),
  );
  return new File([new Uint8Array(zipSync(files))], "my_spotify_data.zip");
}

const playlistTrack = {
  trackName: "Üçüncü",
  artistName: "Sanatçı",
  albumName: "Albüm",
  trackUri: "spotify:track:abc",
};

test("imports nested Spotify Account data from ZIP and ignores unrelated files and podcasts", async () => {
  const file = zipFile({
    "Spotify Account Data/Playlist1.json": {
      playlists: [
        {
          name: "Yol",
          items: [
            { track: playlistTrack, episode: null },
            { track: null, episode: { name: "Podcast" } },
            { track: playlistTrack },
            { track: { trackName: "Unknown artist" } },
            {
              track: null,
              localTrack: { trackName: "Local song", artistName: "Local band" },
            },
          ],
        },
        { name: "Only podcasts", items: [{ episode: { name: "Podcast" } }] },
      ],
    },
    "Spotify Account Data/YourLibrary.json": {
      tracks: [
        {
          artist: "Saved artist",
          album: "Saved album",
          track: "Saved song",
          uri: "spotify:track:def",
        },
      ],
      episodes: [{ name: "Saved episode" }],
    },
    "Spotify Account Data/Userdata.json": { name: "Private profile" },
    "Spotify Account Data/Playlist1.json.bak": {},
  });

  const playlist = {
    title: "Üçüncü",
    artist: "Sanatçı",
    album: "Albüm",
    uri: "spotify:track:abc",
  };
  assert.deepEqual(await importSpotify([file]), [
    {
      name: "Liked Songs",
      liked: true,
      tracks: [
        {
          title: "Saved song",
          artist: "Saved artist",
          album: "Saved album",
          uri: "spotify:track:def",
        },
      ],
      skipped: 0,
    },
    {
      name: "Yol",
      liked: false,
      tracks: [
        playlist,
        playlist,
        { title: "Local song", artist: "Local band" },
      ],
      skipped: 2,
    },
  ]);
});

test("imports loose playlists in Spotify shard order and handles nested track variants", async () => {
  const playlists = ["10", "2"].map((number) =>
    jsonFile(`Playlist${number}.JSON`, [
      {
        playlistName: number,
        tracks: [
          {
            track: {
              name: "Track",
              artists: [{ name: "First" }, "Second"],
              album: { name: "Album" },
            },
          },
          {
            track: {
              name: "Episode",
              artistName: "Host",
              uri: "spotify:episode:abc",
            },
          },
        ],
      },
    ]),
  );
  const actual = await importSpotify(playlists);
  assert.deepEqual(
    actual.map(({ name }) => name),
    ["2", "10"],
  );
  assert.deepEqual(actual[0]?.tracks, [
    { title: "Track", artist: "First, Second", album: "Album" },
  ]);
  assert.equal(actual[0]?.skipped, 1);
});

test("reports malformed JSON, broken ZIPs, non-account inputs and exports without music", async () => {
  await assert.rejects(
    importSpotify([new File(["{"], "Playlist1.json")]),
    /invalid JSON/,
  );
  await assert.rejects(
    importSpotify([new File(["bad"], "Spotify.zip")]),
    /ZIP could not be read/,
  );
  await assert.rejects(
    importSpotify([jsonFile("StreamingHistory_music_0.json", [])]),
    /No Spotify/,
  );
  await assert.rejects(
    importSpotify([jsonFile("YourLibrary.json", { tracks: [null] })]),
    /no importable/,
  );
});

test("rejects selected JSON and compressed ZIP entries above the byte limit", async () => {
  const oversized = " ".repeat(16 * 1024 * 1024 + 1);
  await assert.rejects(
    importSpotify([new File([oversized], "Playlist1.json")]),
    /size limit/,
  );
  await assert.rejects(
    importSpotify([zipFile({ "account/Playlist1.json": { oversized } })]),
    /size limit/,
  );
});
