import { unzipSync } from "fflate";

export type Track = {
  title: string;
  artist: string;
  album?: string;
  uri?: string;
  durationMs?: number;
  legacyKey?: string;
};
export type Collection = {
  name: string;
  liked: boolean;
  tracks: Track[];
  skipped: number;
  sourceId?: string;
  size?: number;
  loaded?: boolean;
  reasons?: Partial<
    Record<"malformed" | "local" | "unavailable" | "unsupported", number>
  >;
};

const MiB = 1024 * 1024;
const MAX_SOURCE_BYTES = 256 * MiB;
const MAX_JSON_BYTES = 16 * MiB;
const MAX_TOTAL_JSON_BYTES = 48 * MiB;
const MAX_SOURCE_FILES = 100;
const MAX_JSON_FILES = 100;
const MAX_ZIP_ENTRIES = 4096;
const MAX_ITEMS = 250_000;

const playlistFile = /^playlist(?:s|[ _-]?\d+)?\.json$/i;
const libraryFile = /^your[ _-]?library(?:[ _-]?\d+)?\.json$/i;
const fileOrder = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
const decoder = new TextDecoder("utf-8", { fatal: true });

class ArchiveLimitError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonempty(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
}

function readTrack(item: unknown): Track | undefined {
  if (
    !isRecord(item) ||
    item.episode ||
    item.type === "episode" ||
    item.type === "podcast"
  ) {
    return;
  }

  // Account exports nest playlist tracks, while YourLibrary lists tracks directly.
  const track = isRecord(item.track)
    ? item.track
    : isRecord(item.localTrack)
      ? item.localTrack
      : item;
  const sourceUri = nonempty(track.trackUri, track.uri, track.spotifyUri);
  if (
    track.type === "episode" ||
    track.type === "podcast" ||
    sourceUri?.startsWith("spotify:episode:")
  )
    return;

  const artists = Array.isArray(track.artists)
    ? track.artists
        .map((artist: unknown) =>
          isRecord(artist) ? nonempty(artist.name) : nonempty(artist),
        )
        .filter(Boolean)
        .join(", ")
    : undefined;
  const title = nonempty(track.trackName, track.track, track.title, track.name);
  const artist = nonempty(track.artistName, track.artist, artists);
  if (!title || !artist) return;

  const album = nonempty(
    track.albumName,
    isRecord(track.album) ? track.album.name : track.album,
  );
  const uri =
    sourceUri?.startsWith("spotify:track:") ||
    sourceUri?.startsWith("spotify:local:")
      ? sourceUri
      : undefined;
  const durationMs = track.duration_ms ?? track.durationMs;
  return {
    title,
    artist,
    ...(album && { album }),
    ...(uri && { uri }),
    ...(typeof durationMs === "number" && durationMs > 0 && { durationMs }),
  };
}

function basename(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? "";
}

function isAccountFile(name: string): boolean {
  return playlistFile.test(name) || libraryFile.test(name);
}

function readCollections(
  files: { name: string; data: Uint8Array }[],
): Collection[] {
  const collections: Collection[] = [];
  const liked: Collection = {
    name: "Liked Songs",
    liked: true,
    tracks: [],
    skipped: 0,
  };
  let totalItems = 0;

  function appendTracks(collection: Collection, items: unknown[]): void {
    totalItems += items.length;
    if (totalItems > MAX_ITEMS)
      throw new ArchiveLimitError(
        "The Spotify export contains too many items.",
      );
    for (const item of items) {
      const track = readTrack(item);
      if (track) collection.tracks.push(track);
      else collection.skipped++;
    }
  }

  for (const { name, data } of files) {
    const isLibrary = libraryFile.test(name);
    const category = isLibrary ? "saved library" : "playlist";
    let payload: unknown;
    try {
      payload = JSON.parse(decoder.decode(data));
    } catch {
      throw new Error(`The Spotify ${category} file contains invalid JSON.`);
    }

    if (isLibrary) {
      if (!isRecord(payload) || !Array.isArray(payload.tracks)) {
        throw new Error(
          "The Spotify saved library file is missing its track list.",
        );
      }
      appendTracks(liked, payload.tracks);
      continue;
    }

    const playlists = Array.isArray(payload)
      ? payload
      : isRecord(payload)
        ? payload.playlists
        : undefined;
    if (!Array.isArray(playlists))
      throw new Error(
        "The Spotify playlist file is missing its playlist list.",
      );
    totalItems += playlists.length;
    if (totalItems > MAX_ITEMS)
      throw new ArchiveLimitError(
        "The Spotify export contains too many items.",
      );
    for (const playlist of playlists) {
      if (!isRecord(playlist)) continue;
      const name = nonempty(playlist.name, playlist.playlistName);
      const items = Array.isArray(playlist.items)
        ? playlist.items
        : playlist.tracks;
      if (!name || !Array.isArray(items)) continue;
      const collection: Collection = {
        name,
        liked: false,
        tracks: [],
        skipped: 0,
      };
      appendTracks(collection, items);
      if (collection.tracks.length) collections.push(collection);
    }
  }

  if (liked.tracks.length) collections.unshift(liked);
  if (collections.length === 0)
    throw new Error("The Spotify export contains no importable music tracks.");
  return collections;
}

export async function importSpotify(files: File[]): Promise<Collection[]> {
  if (files.length > MAX_SOURCE_FILES)
    throw new ArchiveLimitError("Too many files were selected.");

  const inputs = files.filter(
    ({ name }) => /\.zip$/i.test(name) || isAccountFile(name),
  );
  if (inputs.reduce((total, file) => total + file.size, 0) > MAX_SOURCE_BYTES) {
    throw new ArchiveLimitError("The selected Spotify export exceeds 256 MiB.");
  }

  const accountFiles: { name: string; data: Uint8Array }[] = [];
  let jsonBytes = 0;
  let jsonFiles = 0;

  function countJson(size: number): void {
    jsonBytes += size;
    jsonFiles++;
    if (size > MAX_JSON_BYTES || jsonBytes > MAX_TOTAL_JSON_BYTES) {
      throw new ArchiveLimitError(
        "The Spotify data files exceed the supported size limit.",
      );
    }
    if (jsonFiles > MAX_JSON_FILES)
      throw new ArchiveLimitError(
        "The Spotify export contains too many data files.",
      );
  }

  for (const file of inputs) {
    if (!/\.zip$/i.test(file.name)) {
      countJson(file.size);
      accountFiles.push({
        name: file.name,
        data: new Uint8Array(await file.arrayBuffer()),
      });
      continue;
    }

    const data = new Uint8Array(await file.arrayBuffer());
    let zipEntries = 0;
    try {
      const extracted = unzipSync(data, {
        filter(entry) {
          if (++zipEntries > MAX_ZIP_ENTRIES) {
            throw new ArchiveLimitError(
              "The Spotify ZIP contains too many entries.",
            );
          }
          if (!isAccountFile(basename(entry.name))) return false;
          if (entry.compression === 0 && entry.size !== entry.originalSize) {
            throw new Error("Invalid stored ZIP entry size.");
          }
          // fflate uses the declared original size as its fixed inflate buffer.
          countJson(entry.originalSize);
          return true;
        },
      });
      for (const [path, data] of Object.entries(extracted)) {
        accountFiles.push({ name: basename(path), data });
      }
    } catch (error) {
      if (error instanceof ArchiveLimitError) throw error;
      throw new Error(
        "The Spotify ZIP could not be read. Check that the download is complete.",
      );
    }
  }

  if (!accountFiles.length) {
    throw new Error(
      "No Spotify playlist or saved library JSON files were found in the selection.",
    );
  }
  return readCollections(
    accountFiles.sort((a, b) => fileOrder.compare(a.name, b.name)),
  );
}
