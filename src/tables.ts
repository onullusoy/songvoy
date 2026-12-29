import type { Collection, Track } from "./archive.ts";
import { readApple } from "./apple.ts";

function* rows(text: string, sep: string) {
  let row: string[] = [],
    field = "",
    quoted = false,
    closed = false;
  const malformed = () =>
    Error("Invalid CSV quoting. Check the quotes around each value.");
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === undefined) throw malformed();
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === sep || ch === "\n" || ch === "\r" || ch === undefined) {
      if (row.length >= 256)
        throw Error("Too many columns in the playlist file.");
      row.push(field.trim());
      field = "";
      closed = false;
      if (ch !== sep) {
        if (row.some(Boolean)) yield row;
        row = [];
        if (ch === "\r" && text[i + 1] === "\n") i++;
      }
    } else if (closed) {
      if (!/\s/.test(ch)) throw malformed();
    } else if (ch === '"' && !field) quoted = true;
    else field += ch;
    if (field.length > 65536) throw Error("A playlist field is too long.");
  }
}

function decode(bytes: Uint8Array) {
  const encoding =
    bytes[0] === 255 && bytes[1] === 254
      ? "utf-16le"
      : bytes[0] === 254 && bytes[1] === 255
        ? "utf-16be"
        : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw Error("Save the playlist as UTF-8 or Unicode text and try again.");
  }
}

function readTable(text: string, name: string, reserve: () => void) {
  const header = text.trimStart().split(/[\r\n]/, 1)[0];
  if (header.length > 65536) throw Error("The header row is too long.");
  const separator = ["\t", ";", ",", "|"].sort(
    (a, b) => header.split(b).length - header.split(a).length,
  )[0];
  const lines = rows(text, separator);
  const columns = Array.from(lines.next().value || [], (v: string) =>
    v.toLowerCase().replace(/[-_ ]+/g, " "),
  );
  const index = (...keys: string[]) =>
    columns.findIndex((c) => keys.includes(c));
  const titleCol = index(
    "title",
    "name",
    "track",
    "track name",
    "track title",
    "song",
    "song title",
    "song name",
  );
  const artistCol = index(
    "artist",
    "artists",
    "artist name",
    "artist names",
    "artist(s)",
    "artist name(s)",
  );
  const albumCol = index("album", "album title", "album name", "release");
  const videoCol = index("video id", "youtube video id");
  const listCol = index("playlist", "playlist name", "playlist title");
  const isrcCol = index("isrc");
  const durationCol = index("duration ms", "duration (ms)");
  const songvoy = index("songvoy escaped");
  if ((titleCol < 0 || artistCol < 0) && videoCol < 0)
    throw Error(
      "Choose a CSV with title and artist columns, Apple Music tab-separated text or a YouTube playlist with Video ID.",
    );
  const lists = new Map<string, Collection>();
  for (const row of lines) {
    reserve();
    const value = (i: number) => {
      const field = row[i] || "";
      return row[songvoy] === "1" ? field.replace(/^'/, "") : field;
    };
    const group = value(listCol) || name;
    let list = lists.get(group);
    if (!list) {
      list = { name: group, liked: false, skipped: 0, tracks: [] };
      lists.set(group, list);
    }
    const title = value(titleCol),
      artist = value(artistCol),
      album = value(albumCol);
    const videoId = /^[a-zA-Z0-9_-]{11}$/.test(value(videoCol))
      ? value(videoCol)
      : undefined;
    const isrc = value(isrcCol).toUpperCase();
    const durationMs = Number(value(durationCol));
    if (title && artist)
      list.tracks.push({
        title,
        artist,
        ...(album && { album }),
        ...(videoId && { videoId }),
        ...(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) && { isrc }),
        ...(Number.isSafeInteger(durationMs) &&
          durationMs > 0 && { durationMs }),
      });
    else if (videoId)
      list.tracks.push({ title: "Video " + videoId, artist: "", videoId });
    else list.skipped++;
  }
  return [...lists.values()].filter((l) => l.tracks.length);
}

export function readMusicFiles(
  files: { name: string; data: Uint8Array }[],
  limit: number,
) {
  const metadata = new Map<string, Track>();
  const lists: Collection[] = [];
  function reserve() {
    if (--limit < 0)
      throw Error("Too many playlist entries. Import fewer files at once.");
  }
  for (const file of files) {
    const name =
      file.name.replace(/\.[^.]+$/, "").replace(/-videos$/i, "") || "Playlist";
    const text = decode(file.data);
    const collections = /\.xml$/i.test(file.name)
      ? readApple(text, name, reserve)
      : readTable(text, name, reserve);
    for (const list of collections) {
      for (const track of list.tracks)
        if (track.videoId && track.artist) metadata.set(track.videoId, track);
      list.fileSource = true;
      lists.push(list);
    }
  }
  // Takeout playlist rows often contain only the ID. Join the library supplied
  // in the same import without looking anything up on the network.
  for (const list of lists)
    list.tracks = list.tracks.map((t) =>
      t.videoId && !t.artist ? (metadata.get(t.videoId) ?? t) : t,
    );
  return lists;
}
