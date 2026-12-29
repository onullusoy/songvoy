import type { Collection, Track } from "./archive.ts";

export type SpotifyAccount = { accountId: string; id: string; name: string };

type SkipReason = "malformed" | "local" | "unavailable" | "unsupported";
type Session = { token: string; account?: SpotifyAccount };

const api = "https://api.spotify.com";
const pageSize = 50;
const maxPages = 5_000;
const maxRateRetries = 2;
const maxRetryDelayMs = 10_000;
const likedSourceId = "spotify:liked";
const spotifyId = /^[a-z\d_-]+$/i;

class ExpiredAccess extends Error {}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

function nonempty(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
}

function count(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return value;
  }
}

function retryDelay(value: string | null): number {
  if (value === null) return 1_000;
  if (/^\d+$/.test(value)) return Number(value) * 1_000;
  const time = Date.parse(value);
  return Number.isFinite(time) ? Math.max(0, time - Date.now()) : 1_000;
}

async function delay(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (ms === 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

async function get(
  url: URL,
  token: string,
  signal: AbortSignal,
): Promise<unknown> {
  for (let retries = 0; ; retries++) {
    signal.throwIfAborted();
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        signal,
      });
    } catch {
      signal.throwIfAborted();
      throw new Error(
        "Spotify could not be reached. Check your connection and try again.",
      );
    }
    signal.throwIfAborted();
    if (response.status === 401) throw new ExpiredAccess();
    if (response.status === 403) {
      throw new Error(
        "Spotify denied access. Check the app permissions and reconnect.",
      );
    }
    if (response.status === 429) {
      const ms = retryDelay(response.headers.get("Retry-After"));
      if (retries >= maxRateRetries || ms > maxRetryDelayMs) {
        throw new Error("Spotify rate limit reached. Try again later.");
      }
      await delay(ms, signal);
      continue;
    }
    if (!response.ok) {
      throw new Error(
        `Spotify request failed (${response.status}). Try again.`,
      );
    }
    try {
      const body: unknown = await response.json();
      signal.throwIfAborted();
      return body;
    } catch {
      signal.throwIfAborted();
      throw new Error("Spotify returned an invalid response. Try again.");
    }
  }
}

// Read the cursor from Spotify's link and build the actual request locally.
function nextOffset(
  next: unknown,
  path: string,
  previous: number,
): number | undefined {
  if (next === null) return;
  if (typeof next === "string") {
    const url = URL.canParse(next) ? new URL(next) : undefined;
    const raw = url?.searchParams.get("offset");
    const offset = raw && /^\d+$/.test(raw) ? count(Number(raw)) : undefined;
    if (
      url?.origin === api &&
      url.pathname === path &&
      !url.username &&
      !url.password &&
      offset !== undefined &&
      offset > previous
    ) {
      return offset;
    }
  }
  throw new Error("Spotify returned invalid pagination. Try again.");
}

async function* pages(path: string, request: (url: URL) => Promise<unknown>) {
  let offset = 0;
  for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
    const url = new URL(path, api);
    url.search = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset),
    }).toString();
    const page = record(await request(url));
    if (!page || !Array.isArray(page.items)) {
      throw new Error("Spotify returned an incomplete page. Try again.");
    }
    const next = nextOffset(page.next, path, offset);
    const total = count(page.total);
    if (
      (page.offset !== undefined && page.offset !== offset) ||
      (next === undefined &&
        total !== undefined &&
        offset + page.items.length < total)
    )
      throw new Error("Spotify returned an incomplete page. Try again.");
    yield page.items as unknown[];
    if (next === undefined) return;
    offset = next;
  }
  throw new Error("The Spotify list exceeds the supported size.");
}

function parseTrack(value: unknown, liked: boolean): Track | SkipReason {
  const row = record(value);
  if (!row) return "malformed";
  const entry = liked ? row.track : row.item;
  const track = record(entry);
  if (
    row.is_local === true ||
    track?.is_local === true ||
    nonempty(track?.uri)?.startsWith("spotify:local:")
  )
    return "local";
  if (entry === null) return "unavailable";
  if (!track) return "malformed";
  const type = nonempty(track.type);
  if (type && type !== "track") return "unsupported";
  if (
    track.is_playable === false ||
    nonempty(record(track.restrictions)?.reason)
  ) {
    return "unavailable";
  }
  const id = nonempty(track.id);
  const title = nonempty(track.name);
  const artist = Array.isArray(track.artists)
    ? track.artists
        .map((entry: unknown) => nonempty(record(entry)?.name))
        .filter(Boolean)
        .join(", ")
    : "";
  if (type !== "track" || !id || !spotifyId.test(id) || !title || !artist)
    return "malformed";
  const album = nonempty(record(track.album)?.name);
  const durationMs = count(track.duration_ms);
  return {
    title,
    artist,
    uri: "spotify:track:" + id,
    ...(album && { album }),
    ...(durationMs !== undefined && { durationMs }),
  };
}

export function spotify(
  authorize: (signal: AbortSignal, prompt: boolean) => Promise<string>,
) {
  let connection = new AbortController();
  let cached: Session | undefined;
  let prompt = false;

  function reader(caller: AbortSignal, expectedId?: string) {
    const signal = AbortSignal.any([caller, connection.signal]);
    let session: Session | undefined;
    let renewed = false;

    async function read<T>(
      run: (active: Required<Session>) => Promise<T>,
    ): Promise<T> {
      for (;;) {
        signal.throwIfAborted();
        if (!session) {
          if (!cached) {
            const token = await authorize(signal, prompt);
            prompt = false;
            signal.throwIfAborted();
            if (!token.trim()) throw new Error("Connect Spotify to continue.");
            cached = { token };
          }
          session = cached;
        }
        try {
          if (!session.account) {
            const profile = record(
              await get(new URL("/v1/me", api), session.token, signal),
            );
            const accountId = nonempty(profile?.account_id);
            const id = nonempty(profile?.id);
            if (!accountId || !id)
              throw new Error("Spotify did not return an account identifier.");
            session.account = {
              accountId,
              id,
              name: nonempty(profile?.display_name) ?? id,
            };
          }
          const account = session.account;
          signal.throwIfAborted();
          if (expectedId !== undefined && account.accountId !== expectedId) {
            cached = undefined;
            prompt = true;
            throw new Error(
              "The connected Spotify account changed. Reconnect the original account to continue.",
            );
          }
          expectedId = account.accountId;
          const result = await run({ token: session.token, account });
          signal.throwIfAborted();
          return result;
        } catch (error) {
          if (!(error instanceof ExpiredAccess)) throw error;
          if (cached === session) cached = undefined;
          session = undefined;
          if (renewed)
            throw new Error("Spotify access expired. Reconnect and try again.");
          renewed = true;
        }
      }
    }

    return {
      account: () => read(async ({ account }) => ({ ...account })),
      request: (url: URL) => read(({ token }) => get(url, token, signal)),
    };
  }

  return {
    disconnect(): void {
      connection.abort();
      connection = new AbortController();
      cached = undefined;
      prompt = true;
    },

    async library(
      signal: AbortSignal,
    ): Promise<{ account: SpotifyAccount; lists: Collection[] }> {
      const source = reader(signal);
      const account = await source.account();
      const lists: Collection[] = [];
      const seen = new Set<string>();
      for await (const items of pages("/v1/me/playlists", source.request)) {
        for (const value of items) {
          const playlist = record(value);
          if (record(playlist?.owner)?.id !== account.id) continue;
          const sourceId = nonempty(playlist?.id);
          const name = nonempty(playlist?.name);
          if (
            !sourceId ||
            !spotifyId.test(sourceId) ||
            !name ||
            seen.has(sourceId)
          )
            continue;
          seen.add(sourceId);
          const size = count(record(playlist?.items)?.total);
          lists.push({
            name,
            liked: false,
            tracks: [],
            skipped: 0,
            sourceId,
            loaded: false,
            ...(size !== undefined && { size }),
          });
        }
      }
      lists.push({
        name: "Liked Songs",
        liked: true,
        tracks: [],
        skipped: 0,
        sourceId: likedSourceId,
        loaded: false,
      });
      return { account, lists };
    },

    async load(
      account: SpotifyAccount,
      list: Collection,
      signal: AbortSignal,
    ): Promise<Collection> {
      const { sourceId } = list;
      if (
        list.liked
          ? sourceId !== likedSourceId
          : !sourceId || !spotifyId.test(sourceId)
      ) {
        throw new Error(
          "Choose a playlist from the connected Spotify library.",
        );
      }
      const path = list.liked
        ? "/v1/me/tracks"
        : `/v1/playlists/${sourceId}/items`;
      const source = reader(signal, account.accountId);
      const tracks: Track[] = [];
      const reasons: Partial<Record<SkipReason, number>> = {};
      let size = 0;
      let skipped = 0;
      for await (const items of pages(path, source.request)) {
        size += items.length;
        for (const row of items) {
          const track = parseTrack(row, list.liked);
          if (typeof track === "string") {
            reasons[track] = (reasons[track] ?? 0) + 1;
            skipped++;
          } else {
            tracks.push(track);
          }
        }
      }
      return { ...list, tracks, skipped, reasons, size, loaded: true };
    },
  };
}
