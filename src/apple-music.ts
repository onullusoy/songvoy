import type { Collection, Track } from "./archive.ts";
import {
  ItemRejected,
  PlaylistMismatch,
  RejectedWrite,
  type Destination,
} from "./transfer.ts";

const origin = "https://api.music.apple.com";
const playlistsPath = "/v1/me/library/playlists";
const libraryId = /^[a-z\d][a-z\d_.-]*$/i;
const songId = /^\d+$/;
const maxPages = 5_000;
const maxSourceItems = 250_000;

class MissingResource extends Error {}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}

function nonempty(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
}

function validId(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value === "string" && pattern.test(value)) return value;
}

function data(value: unknown): unknown[] {
  const rows = record(value)?.data;
  if (!Array.isArray(rows))
    throw new Error("Apple Music returned an incomplete response. Try again.");
  return rows;
}

function playlist(value: unknown) {
  const row = record(value);
  if (row?.type !== "library-playlists") return;
  const attributes = record(row.attributes);
  if (!attributes) return;
  const id = validId(row.id, libraryId);
  const name = attributes.name;
  if (!id || typeof name !== "string" || !name.trim()) return;
  return {
    id,
    name,
    privateAndEditable:
      attributes.isPublic === false && attributes.canEdit === true,
  };
}

function trackMetadata(attributes: Record<string, unknown> | undefined) {
  const title = nonempty(attributes?.name);
  const artist = nonempty(attributes?.artistName);
  if (!title || !artist) return;
  const album = nonempty(attributes?.albumName);
  const durationMs = attributes?.durationInMillis;
  return {
    title,
    artist,
    ...(album && { album }),
    ...(typeof durationMs === "number" &&
      Number.isSafeInteger(durationMs) &&
      durationMs > 0 && { durationMs }),
  };
}

function catalogSongId(row: Record<string, unknown> | undefined) {
  if (row?.type === "songs") return validId(row.id, songId);
  if (row?.type === "library-songs")
    return validId(
      record(record(row.attributes)?.playParams)?.catalogId,
      songId,
    );
}

// Follow Apple's cursor within this resource only. Rebuild the query locally
// so that arbitrary query parameters do not leave the browser.
function nextOffset(next: unknown, path: string, previous: number) {
  if (next === undefined) return;
  const base = new URL(path, origin);
  if (typeof next === "string" && URL.canParse(next, base)) {
    const url = new URL(next, base);
    const [offset, ...duplicates] = url.searchParams.getAll("offset");
    const value = Number(offset);
    if (
      url.origin === origin &&
      url.pathname === path &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !duplicates.length &&
      offset &&
      /^\d+$/.test(offset) &&
      Number.isSafeInteger(value) &&
      value > previous
    )
      return value;
  }
  throw new Error("Apple Music returned invalid pagination. Try again.");
}

export function appleMusic(
  developerToken: string,
  userToken: string,
  pause: AbortSignal,
  sessionId: string = crypto.randomUUID(),
): Destination & {
  checkTarget(id: string, owner: string, title: string): Promise<void>;
  verify(
    id: string,
    owner: string,
    title: string,
    expected: string[],
  ): Promise<void>;
  listTargets(title: string): Promise<{ id: string; name: string }[]>;
  readPlaylists(): Promise<Collection[]>;
} {
  const approvedTargets = new Set<string>();
  let storefront: string | undefined;

  async function request(
    url: URL,
    status: number,
    body?: object,
  ): Promise<unknown> {
    const write = body !== undefined;
    if (write && pause.aborted)
      throw new RejectedWrite("Apple Music transfer was paused.");
    const timeout = AbortSignal.timeout(write ? 60_000 : 30_000);
    // Let in-flight writes settle during pause, since Apple may already have
    // applied them. A lost response leaves the transfer checkpoint pending.
    const signal = write ? timeout : AbortSignal.any([pause, timeout]);
    pause.throwIfAborted();
    const unconfirmed =
      "Apple Music did not confirm the change. Check the destination before retrying.";
    let response: Response;
    try {
      response = await fetch(url, {
        method: write ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + developerToken,
          ...(url.pathname.startsWith("/v1/me/") && {
            "Music-User-Token": userToken,
          }),
          ...(write && { "Content-Type": "application/json" }),
        },
        body: JSON.stringify(body),
        signal,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
    } catch {
      if (!write) pause.throwIfAborted();
      throw new Error(
        write ? unconfirmed : "Apple Music could not be reached. Try again.",
      );
    }
    if (!write) pause.throwIfAborted();
    if (response.status !== status) {
      if (!write && response.status === 404)
        throw new MissingResource(
          "Apple Music could not find this library item.",
        );
      const error =
        response.status === 401 || response.status === 403
          ? "Apple Music denied access. Reconnect and check your subscription."
          : response.status === 429
            ? "Apple Music rate limit reached. Try again later."
            : `Apple Music request failed (${response.status}).`;
      if (!write) throw new Error(error);
      if ([400, 409, 422].includes(response.status))
        throw new ItemRejected(error);
      if ([401, 403, 404, 429].includes(response.status))
        throw new RejectedWrite(error);
      throw new Error(unconfirmed);
    }
    if (status === 204) return;
    try {
      const json: unknown = await response.json();
      if (!write) pause.throwIfAborted();
      return json;
    } catch {
      if (!write) pause.throwIfAborted();
      throw new Error(
        write
          ? unconfirmed
          : "Apple Music returned an invalid response. Try again.",
      );
    }
  }

  async function* pages(path: string) {
    let offset = 0;
    for (let page = 0; page < maxPages; page++) {
      const url = new URL(path, origin);
      if (offset > 0) url.searchParams.set("offset", String(offset));
      const payload = await request(url, 200);
      const rows = data(payload);
      const next = nextOffset(record(payload)?.next, path, offset);
      yield rows;
      if (next === undefined) return;
      offset = next;
    }
    throw new Error("The Apple Music list exceeds the supported size.");
  }

  async function* libraryPlaylists() {
    const seen = new Set<string>();
    for await (const rows of pages(playlistsPath)) {
      for (const row of rows) {
        const list = playlist(row);
        if (!list)
          throw new Error(
            "Apple Music returned incomplete playlist details. Try again.",
          );
        if (seen.has(list.id)) continue;
        seen.add(list.id);
        yield list;
      }
    }
  }

  async function getStorefront() {
    const rows = data(await request(new URL("/v1/me/storefront", origin), 200));
    const row = record(rows[0]);
    const id = validId(row?.id, /^[a-z]{2}$/);
    if (rows.length !== 1 || row?.type !== "storefronts" || !id)
      throw new Error("Apple Music did not return your storefront.");
    return id;
  }

  async function checkTarget(id: string, owner: string, title: string) {
    approvedTargets.delete(id);
    const mismatch = new PlaylistMismatch(
      "Choose a private, editable playlist with the same title in this Apple Music session.",
    );
    if (owner !== sessionId || !libraryId.test(id)) throw mismatch;
    const response = await request(
      new URL(`${playlistsPath}/${id}`, origin),
      200,
    ).catch((error: unknown) => {
      if (error instanceof MissingResource) throw mismatch;
      throw error;
    });
    const rows = data(response);
    const list = playlist(rows[0]);
    if (
      rows.length !== 1 ||
      list?.id !== id ||
      list.name !== title ||
      !list.privateAndEditable
    )
      throw mismatch;
    approvedTargets.add(id);
  }

  async function verifySong(row: unknown) {
    const song = record(row);
    const directId = catalogSongId(song);
    if (directId || song?.type !== "library-songs") return directId;
    const id = validId(song.id, libraryId);
    if (!id) return;
    const url = new URL(`/v1/me/library/songs/${id}/catalog`, origin);
    try {
      const response = await request(url, 200);
      const rows = data(response);
      const catalog = record(rows[0]);
      if (
        rows.length === 1 &&
        record(response)?.next === undefined &&
        catalog?.type === "songs"
      )
        return validId(catalog.id, songId);
    } catch (error) {
      if (!(error instanceof MissingResource)) throw error;
    }
  }

  return {
    async account() {
      storefront = await getStorefront();
      return { id: sessionId, name: "Apple Music" };
    },
    async search(track) {
      storefront ??= await getStorefront();
      const url = new URL(`/v1/catalog/${storefront}/search`, origin);
      url.search = new URLSearchParams({
        term: `${track.artist} ${track.title}`,
        types: "songs",
        limit: "5",
      }).toString();
      const result = record(await request(url, 200));
      const results = record(result?.results);
      if (!results)
        throw new Error("Apple Music returned incomplete search results.");
      if (results.songs === undefined) return [];
      return data(results.songs).map((value) => {
        const row = record(value);
        const id = row?.type === "songs" && validId(row.id, songId);
        const metadata = trackMetadata(record(row?.attributes));
        if (!id || !metadata)
          throw new Error("Apple Music returned incomplete song details.");
        const { artist, ...details } = metadata;
        return { id, channel: artist, ...details };
      });
    },
    async create(name) {
      if (!name.trim())
        throw new ItemRejected("Enter an Apple Music playlist title.");
      const rows = data(
        await request(new URL(playlistsPath, origin), 201, {
          attributes: { name, isPublic: false },
        }),
      );
      const created = playlist(rows[0]);
      if (
        rows.length !== 1 ||
        !created?.privateAndEditable ||
        created.name !== name
      )
        throw new Error(
          "Apple Music did not confirm creation of a private playlist.",
        );
      approvedTargets.add(created.id);
      return created.id;
    },
    async append(playlistId, id) {
      if (!approvedTargets.has(playlistId))
        throw new RejectedWrite(
          "Verify the private Apple Music playlist before editing it.",
        );
      if (!songId.test(id))
        throw new ItemRejected("Choose an Apple Music catalog song.");
      await request(new URL(`${playlistsPath}/${playlistId}/tracks`, origin), 204, {
        data: [{ id, type: "songs" }],
      });
    },
    async like() {
      throw new RejectedWrite(
        "Apple Music ratings are unavailable for transfers.",
      );
    },
    checkTarget,
    async verify(id, owner, title, expected) {
      await checkTarget(id, owner, title);
      approvedTargets.delete(id);
      let index = 0;
      for await (const rows of pages(`${playlistsPath}/${id}/tracks`)) {
        for (const row of rows) {
          const song =
            index < expected.length ? await verifySong(row) : undefined;
          if (!song || song !== expected[index])
            throw new PlaylistMismatch(
              "Apple Music playlist tracks or order could not be verified.",
            );
          index++;
        }
      }
      if (index !== expected.length)
        throw new PlaylistMismatch(
          "Apple Music has not returned every playlist track. Verify again later.",
        );
      approvedTargets.add(id);
    },
    async listTargets(title) {
      const targets: { id: string; name: string }[] = [];
      for await (const list of libraryPlaylists()) {
        if (list.privateAndEditable && list.name === title)
          targets.push({ id: list.id, name: list.name });
      }
      return targets;
    },
    async readPlaylists() {
      const lists: Collection[] = [];
      let items = 0;
      function reserve(count: number) {
        items += count;
        if (items > maxSourceItems)
          throw new Error("The Apple Music library exceeds the supported size.");
      }
      for await (const { id, name } of libraryPlaylists()) {
        reserve(1);
        const tracks: Track[] = [];
        const reasons: NonNullable<Collection["reasons"]> = {};
        let size = 0;
        for await (const rows of pages(`${playlistsPath}/${id}/tracks`)) {
          reserve(rows.length);
          size += rows.length;
          for (const value of rows) {
            const row = record(value);
            if (
              row?.type === "music-videos" ||
              row?.type === "library-music-videos"
            ) {
              reasons.unsupported = (reasons.unsupported ?? 0) + 1;
              continue;
            }
            const attributes = record(row?.attributes);
            const metadata = trackMetadata(attributes);
            if (
              !metadata ||
              (row?.type !== "library-songs" && row?.type !== "songs")
            ) {
              reasons.malformed = (reasons.malformed ?? 0) + 1;
              continue;
            }
            const catalogId = catalogSongId(row);
            const isrc = nonempty(attributes?.isrc);
            tracks.push({
              ...metadata,
              ...(catalogId && { uri: "apple-music:song:" + catalogId }),
              ...(isrc && { isrc }),
            });
          }
        }
        lists.push({
          name,
          sourceId: id,
          liked: false,
          tracks,
          size,
          skipped: size - tracks.length,
          reasons,
          loaded: true,
        });
      }
      return lists;
    },
  };
}
