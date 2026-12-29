import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, strFromU8, zipSync, unzipSync } from "fflate";
import { importPlaylists } from "../src/archive.ts";
import { musicSearch } from "../src/guide.ts";
import { playlistDownload } from "../src/playlist-export.ts";

const file = (name: string, content: string | Uint8Array) =>
  new File(
    [typeof content === "string" ? content : new Uint8Array(content)],
    name,
  );

test("Apple Music Unicode text keeps order, accents, and repeated songs", async () => {
  const text =
    "\ufeffName\tArtist\tAlbum\tLocation\rŞarkı\tİz\tA\tfile:///private\rŞarkı\tİz\tA\tfile:///private";
  const [list] = await importPlaylists([
    file("Ankara.txt", Buffer.from(text, "utf16le")),
  ]);
  assert.equal(list.name, "Ankara");
  assert.deepEqual(
    list.tracks,
    Array(2).fill({ title: "Şarkı", artist: "İz", album: "A" }),
  );
});

test("Deezer and TIDAL CSVs handle quoted lines, alternative separators, headers, ISRC and groups", async () => {
  const [a, b, c] = await importPlaylists([
    file(
      "Deezer.csv",
      'title,artist,album,isrc\r\n"Night, ""Blue""","A\nB",Home,gbabc2300123\r\nInvalid,,,',
    ),
    file(
      "TIDAL.csv",
      "Track Name;Artist Name;Album Name;Playlist Name\r\nB;Band;Two;Drive\nC;Solo;;Run\nB;Band;Two;Drive",
    ),
  ]);
  assert.deepEqual(a.tracks, [
    {
      title: 'Night, "Blue"',
      artist: "A\nB",
      album: "Home",
      isrc: "GBABC2300123",
    },
  ]);
  assert.equal(a.skipped, 1);
  assert.deepEqual([b.name, b.tracks.length, c.name], ["Drive", 2, "Run"]);
});

test("Takeout joins playlist video IDs with library rows offline and preserves unmatched links", async () => {
  const zip = zipSync({
    "Takeout/YouTube and YouTube Music/playlists/Day-videos.csv": strToU8(
      "Video ID,Playlist Video Creation Timestamp\naaaaaaaaaaa,2025\n-bbb_bbbbbb,2025\naaaaaaaaaaa,2025\nbad!,2025",
    ),
    "Takeout/YouTube and YouTube Music/music-library-songs.csv": strToU8(
      "Video ID,Song Title,Album Title,Artist Name\naaaaaaaaaaa,Day,One,A",
    ),
    "Takeout/YouTube and YouTube Music/history/watch-history.csv": strToU8(
      "Video ID,Song Title,Artist Name\n-bbb_bbbbbb,Not in library,A",
    ),
  });
  const result = await importPlaylists([file("takeout.zip", zip)]);
  assert.equal(result.length, 2);
  const [list] = result;
  assert.equal(list.name, "Day");
  assert.deepEqual(
    list.tracks.map((t) => t.title),
    ["Day", "Video -bbb_bbbbbb", "Day"],
  );
  assert.equal(list.skipped, 1);
  assert.equal(
    musicSearch(list.tracks[1]),
    "https://music.youtube.com/watch?v=-bbb_bbbbbb",
  );
  const out = playlistDownload([list]);
  assert.match(
    strFromU8(out.data),
    /https:\/\/music.youtube.com\/watch\?v=-bbb_bbbbbb/,
  );
  const [reopened] = await importPlaylists([file(out.name, out.data)]);
  assert.deepEqual(reopened.tracks, list.tracks);
});

test("multiple playlists round-trip safely through a ZIP including collisions and formula-like text", async () => {
  const first = {
    name: "../../Day",
    liked: false,
    skipped: 0,
    tracks: [
      { title: "=1+1", artist: "'One", album: "@Home", durationMs: 3456 },
    ],
  };
  const second = { ...first, tracks: [{ title: "-Take", artist: "+More" }] };
  const out = playlistDownload([first, second]);
  const entries = unzipSync(out.data);
  assert.deepEqual(Object.keys(entries), [
    "SongVoy/songvoy-001-day.csv",
    "SongVoy/songvoy-002-day.csv",
  ]);
  assert.match(
    strFromU8(Object.values(entries)[0]),
    /"'=1\+1","''One","'@Home"/,
  );
  const restored = await importPlaylists([file(out.name, out.data)]);
  assert.deepEqual(
    restored.map((l) => l.tracks),
    [first.tracks, second.tracks],
  );
  assert.equal(restored[0].name, first.name);
});

test("invalid files fail without guessing titles or using unrelated ZIP data", async () => {
  await assert.rejects(
    importPlaylists([file("one.csv", 'title,artist\n"bad,A')]),
    /quoting/,
  );
  await assert.rejects(
    importPlaylists([file("one.csv", "user,location\nA,B")]),
    /title and artist/,
  );
  await assert.rejects(
    importPlaylists([file("one.csv", "Video ID\nnot-an-id")]),
    /No songs/,
  );
  await assert.rejects(
    importPlaylists([
      file("one.zip", zipSync({ "history.csv": strToU8("title,artist\nA,B") })),
    ]),
    /No playlist/,
  );
  assert.throws(() => playlistDownload([]), /Choose/);
});
