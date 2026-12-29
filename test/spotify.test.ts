import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { spotify, type SpotifyAccount } from "../src/spotify.ts";

const origin = "https://api.spotify.com";
const profile = {
  account_id: "immutable",
  id: "legacy",
  display_name: "Çağla",
};
const account: SpotifyAccount = {
  accountId: "immutable",
  id: "legacy",
  name: "Çağla",
};
const signal = () => new AbortController().signal;
const authorize = async () => "synthetic-token";

function playlist(id: number, size: number, owner = profile.id) {
  return {
    id: `list${id}`,
    name: "Gece Şarkıları",
    owner: { id: owner },
    items: { total: size },
  };
}

function track(id: number) {
  return {
    id: `track${id}`,
    type: "track",
    name: id === 1 ? "Aynı Şarkı (Canlı)" : "Aynı Şarkı",
    artists: [{ name: "Öykü" }, { name: "Çağrı" }],
    album: { name: "Şehir" },
    duration_ms: 193_000,
  };
}

function page(url: URL, rows: unknown[]) {
  const offset = Number(url.searchParams.get("offset"));
  const limit = Number(url.searchParams.get("limit"));
  const next = new URL(url);
  next.searchParams.set("offset", String(offset + limit));
  return Response.json({
    items: rows.slice(offset, offset + limit),
    next: offset + limit < rows.length ? next.href : null,
    offset,
    total: rows.length,
  });
}

function mockApi(
  t: TestContext,
  handle: (url: URL, init: RequestInit) => Response | Promise<Response>,
) {
  return t.mock.method(
    globalThis,
    "fetch",
    async (input: URL, init: RequestInit) => {
      const url = new URL(input);
      assert.equal(url.origin, origin);
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      assert.ok(
        new Headers(init.headers).get("Authorization")?.startsWith("Bearer "),
      );
      assert.ok(init.signal instanceof AbortSignal);
      return handle(url, init);
    },
  );
}

test("pages through 65 owned playlists and 800 saves, loading only selected collections", async (t) => {
  const owned = Array.from({ length: 65 }, (_, i) =>
    playlist(i, i === 0 ? 56 : 24),
  );
  const allLists = [
    playlist(700, 2, "immutable"),
    ...owned,
    playlist(701, 9, "editorial"),
  ];
  const saved = Array.from({ length: 800 }, (_, i) => ({
    track: track(i + 1500),
  }));
  const counts = new Map<string, number>();
  mockApi(t, (url) => {
    const path = url.pathname;
    counts.set(path, (counts.get(path) ?? 0) + 1);
    if (path === "/v1/me") return Response.json(profile);
    if (path === "/v1/me/playlists") return page(url, allLists);
    if (path === "/v1/me/tracks") return page(url, saved);
    const id = Number(/^\/v1\/playlists\/list(\d+)\/items$/.exec(path)?.[1]);
    assert.ok(owned[id], `Unexpected path: ${path}`);
    const rows = Array.from({ length: owned[id].items.total }, (_, i) => ({
      item: track(id === 0 && i === 55 ? 0 : (id * 24 + i) % 1500),
    }));
    return page(url, rows);
  });
  const source = spotify(authorize);
  const library = await source.library(signal());
  assert.deepEqual(library.account, account);
  assert.equal(library.lists.length, 66);
  assert.deepEqual(
    library.lists.slice(0, -1).map((list) => list.sourceId),
    owned.map((row) => row.id),
  );
  assert.equal(library.lists[0].size, 56);
  assert.equal(library.lists[0].name, library.lists[1].name);
  assert.ok(
    library.lists.every(
      (list) => list.loaded === false && list.tracks.length === 0,
    ),
  );
  const liked = library.lists[65];
  assert.equal(liked.liked, true);
  assert.equal(liked.size, undefined);
  assert.deepEqual(
    [...counts],
    [
      ["/v1/me", 1],
      ["/v1/me/playlists", 2],
    ],
  );

  const first = await source.load(account, library.lists[0], signal());
  assert.equal(first.loaded, true);
  assert.equal(first.tracks.length, 56);
  assert.equal(first.tracks[49].uri, "spotify:track:track49");
  assert.equal(first.tracks[50].uri, "spotify:track:track50");
  assert.equal(first.tracks[55].uri, first.tracks[0].uri);
  assert.deepEqual(first.tracks[1], {
    uri: "spotify:track:track1",
    title: "Aynı Şarkı (Canlı)",
    artist: "Öykü, Çağrı",
    album: "Şehir",
    durationMs: 193_000,
  });
  assert.equal(counts.get("/v1/playlists/list0/items"), 2);
  assert.equal(counts.size, 3);

  const unique = new Set(first.tracks.map((row) => row.uri));
  for (const list of library.lists.slice(1, -1)) {
    for (const row of (await source.load(account, list, signal())).tracks)
      unique.add(row.uri);
  }
  assert.equal(unique.size, 1500);
  assert.equal(counts.has("/v1/me/tracks"), false);
  const likes = await source.load(account, liked, signal());
  assert.equal(likes.size, 800);
  assert.equal(likes.tracks[799].uri, "spotify:track:track2299");
  assert.equal(counts.get("/v1/me/tracks"), 16);
  for (const row of likes.tracks) unique.add(row.uri);
  assert.equal(unique.size, 2300);
  assert.equal(counts.get("/v1/me"), 1);
});

test("separates skipped rows and preserves playable metadata across a short page", async (t) => {
  mockApi(t, (url) => {
    if (url.pathname === "/v1/me") return Response.json(profile);
    if (url.pathname === "/v1/me/playlists")
      return page(url, [playlist(1, 10)]);
    assert.equal(url.pathname, "/v1/playlists/list1/items");
    if (url.searchParams.get("offset") === "0") {
      return Response.json({
        items: [
          { item: track(1) },
          { is_local: true, item: null },
          { item: null },
          { item: { ...track(4), type: "episode" } },
          { item: { ...track(5), is_playable: false } },
        ],
        next: origin + url.pathname + "?offset=7&limit=5&other=ignored",
      });
    }
    assert.equal(url.searchParams.get("offset"), "7");
    assert.equal(url.searchParams.get("limit"), "50");
    assert.equal(url.searchParams.has("other"), false);
    return Response.json({
      items: [
        {},
        { item: { ...track(8), uri: "spotify:local:artist:album:title:90" } },
        { item: { ...track(8), restrictions: { reason: "market" } } },
        { item: { ...track(8), artists: [] } },
        { item: track(1) },
      ],
      next: null,
    });
  });
  const source = spotify(authorize);
  const { lists } = await source.library(signal());
  const loaded = await source.load(account, lists[0], signal());
  assert.equal(loaded.size, 10);
  assert.equal(loaded.skipped, 8);
  assert.deepEqual(loaded.reasons, {
    local: 2,
    unavailable: 3,
    unsupported: 1,
    malformed: 2,
  });
  assert.deepEqual(
    loaded.tracks.map((row) => row.uri),
    ["spotify:track:track1", "spotify:track:track1"],
  );
  assert.equal(lists[0].loaded, false);
  assert.deepEqual(lists[0].tracks, []);
});

test("refreshes expired access after a page and checks the immutable account before retrying", async (t) => {
  let authorizations = 0;
  let changed = false;
  const calls: string[] = [];
  mockApi(t, (url, init) => {
    const token = new Headers(init.headers).get("Authorization")!;
    const offset = url.searchParams.get("offset");
    calls.push(`${url.pathname}:${offset}:${token}`);
    if (url.pathname === "/v1/me") {
      return Response.json(
        token === "Bearer token1"
          ? profile
          : {
              ...profile,
              account_id: changed ? "another-account" : profile.account_id,
            },
      );
    }
    if (url.pathname === "/v1/me/playlists")
      return page(url, [playlist(1, 51)]);
    if (offset === "50" && token === "Bearer token1")
      return new Response(null, { status: 401 });
    return page(
      url,
      Array.from({ length: 51 }, (_, i) => ({ item: track(i) })),
    );
  });
  const source = spotify(async () => `token${++authorizations}`);
  const { lists } = await source.library(signal());
  assert.equal(
    (await source.load(account, lists[0], signal())).tracks.length,
    51,
  );
  assert.deepEqual(calls.slice(-4), [
    "/v1/playlists/list1/items:0:Bearer token1",
    "/v1/playlists/list1/items:50:Bearer token1",
    "/v1/me:null:Bearer token2",
    "/v1/playlists/list1/items:50:Bearer token2",
  ]);

  source.disconnect();
  changed = true;
  await assert.rejects(
    source.load(account, lists[0], signal()),
    /account changed/,
  );
  assert.equal(calls.at(-1), "/v1/me:null:Bearer token3");
  changed = false;
  await source.load(account, lists[0], signal());
  assert.equal(authorizations, 4);
});

test("rejects an account switch between pages before reading more tracks", async (t) => {
  let authorizations = 0;
  let trackRequests = 0;
  mockApi(t, (url, init) => {
    const renewed =
      new Headers(init.headers).get("Authorization") === "Bearer token2";
    if (url.pathname === "/v1/me") {
      return Response.json(
        renewed ? { ...profile, account_id: "different" } : profile,
      );
    }
    if (url.pathname === "/v1/me/playlists")
      return page(url, [playlist(1, 51)]);
    trackRequests++;
    if (url.searchParams.get("offset") === "50")
      return new Response(null, { status: 401 });
    return page(
      url,
      Array.from({ length: 51 }, (_, i) => ({ item: track(i) })),
    );
  });
  const source = spotify(async () => `token${++authorizations}`);
  const { lists } = await source.library(signal());
  await assert.rejects(
    source.load(account, lists[0], signal()),
    /account changed/,
  );
  assert.equal(authorizations, 2);
  assert.equal(trackRequests, 2);
  assert.equal(lists[0].loaded, false);
});

test("bounds repeated 401s, distinguishes 403 and network errors, and rejects incomplete pages", async (t) => {
  let authorizations = 0;
  let mode = "unauthorized";
  const fetch = mockApi(t, (url) => {
    if (mode === "unauthorized") return new Response(null, { status: 401 });
    if (url.pathname === "/v1/me") return Response.json(profile);
    if (mode === "forbidden") return new Response(null, { status: 403 });
    if (mode === "offline") throw new TypeError("fixture network error");
    if (mode === "malformed") return new Response("invalid JSON");
    if (url.searchParams.get("offset") === "0") {
      return Response.json({
        items: [playlist(1, 5)],
        next: origin + url.pathname + "?offset=1",
      });
    }
    return Response.json({ next: null });
  });
  const source = spotify(async () => `token${++authorizations}`);
  await assert.rejects(source.library(signal()), /access expired/);
  assert.equal(authorizations, 2);
  assert.equal(fetch.mock.callCount(), 2);

  mode = "forbidden";
  await assert.rejects(source.library(signal()), /denied access/);
  mode = "offline";
  await assert.rejects(source.library(signal()), /could not be reached/);
  mode = "malformed";
  await assert.rejects(source.library(signal()), /invalid response/);
  mode = "incomplete";
  await assert.rejects(source.library(signal()), /incomplete page/);
  assert.equal(authorizations, 3);
});

test("requires account_id and never substitutes the playlist owner ID", async (t) => {
  const fetch = mockApi(t, () => Response.json({ id: profile.id }));
  await assert.rejects(
    spotify(authorize).library(signal()),
    /account identifier/,
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test("rejects untrusted or nonadvancing pagination links without requesting them", async (t) => {
  for (const next of [
    "https://example.test/v1/me/playlists?offset=50",
    origin + "/v1/me/tracks?offset=50",
    origin + "/v1/me/playlists?offset=0",
    origin + "/v1/me/playlists?offset=-1",
  ]) {
    await t.test(next, async (sub) => {
      const fetch = mockApi(sub, (url) =>
        url.pathname === "/v1/me"
          ? Response.json(profile)
          : Response.json({ items: [playlist(0, 0)], next }),
      );
      await assert.rejects(
        spotify(authorize).library(signal()),
        /invalid pagination/,
      );
      assert.equal(fetch.mock.callCount(), 2);
    });
  }
});

test("retries 429 within budget and surfaces longer server delays immediately", async (t) => {
  let requests = 0;
  let retryAfter = "0";
  let allowSuccess = true;
  mockApi(t, (url) => {
    if (url.pathname === "/v1/me") return Response.json(profile);
    requests++;
    if (requests === 3 && allowSuccess) return page(url, []);
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": retryAfter },
    });
  });
  const source = spotify(authorize);
  assert.equal((await source.library(signal())).lists.length, 1);
  assert.equal(requests, 3);

  requests = 0;
  allowSuccess = false;
  await assert.rejects(source.library(signal()), /rate limit/);
  assert.equal(requests, 3);

  requests = 0;
  retryAfter = "120";
  await assert.rejects(source.library(signal()), /rate limit/);
  assert.equal(requests, 1);

  requests = 0;
  retryAfter = new Date(Date.now() + 120_000).toUTCString();
  await assert.rejects(source.library(signal()), /rate limit/);
  assert.equal(requests, 1);
});

test("cancels rate waits and makes no follow-up request after cancellation", async (t) => {
  let enteredRateWait!: () => void;
  const rateResponse = new Promise<void>((resolve) => {
    enteredRateWait = resolve;
  });
  const fetch = mockApi(t, (url) => {
    if (url.pathname === "/v1/me") return Response.json(profile);
    enteredRateWait();
    return new Response(null, { status: 429, headers: { "Retry-After": "9" } });
  });
  const controller = new AbortController();
  const reading = spotify(authorize).library(controller.signal);
  await rateResponse;
  await new Promise<void>((resolve) => setImmediate(resolve));
  controller.abort();
  await assert.rejects(reading, { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 2);
});

test("disconnect cancels in-flight authorization, discards late results and starts a fresh session", async (t) => {
  let resolveFirst!: (token: string) => void;
  let authSignal!: AbortSignal;
  let authorizations = 0;
  const fetch = mockApi(t, (url, init) => {
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer next-token",
    );
    return url.pathname === "/v1/me" ? Response.json(profile) : page(url, []);
  });
  const source = spotify(async (signal) => {
    authSignal = signal;
    if (++authorizations > 1) return "next-token";
    return new Promise<string>((resolve) => {
      resolveFirst = resolve;
    });
  });
  const reading = source.library(signal());
  source.disconnect();
  assert.equal(authSignal.aborted, true);
  resolveFirst("stale-token");
  await assert.rejects(reading, { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 0);
  await source.library(signal());
  assert.equal(authorizations, 2);
  assert.equal(fetch.mock.callCount(), 2);
});

test("passes cancellation to an in-flight playlist request without retrying", async (t) => {
  let requestStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    requestStarted = resolve;
  });
  let requests = 0;
  mockApi(t, (url, init) => {
    if (url.pathname === "/v1/me") return Response.json(profile);
    if (url.pathname === "/v1/me/playlists") return page(url, [playlist(1, 5)]);
    requests++;
    const requestSignal = init.signal!;
    return new Promise<Response>((_, reject) => {
      requestSignal.addEventListener(
        "abort",
        () => reject(requestSignal.reason),
        { once: true },
      );
      requestStarted();
    });
  });
  const source = spotify(authorize);
  const { lists } = await source.library(signal());
  const controller = new AbortController();
  const reading = source.load(account, lists[0], controller.signal);
  await started;
  controller.abort();
  await assert.rejects(reading, { name: "AbortError" });
  assert.equal(requests, 1);
  assert.equal(lists[0].loaded, false);
});

test("does not commit a truncated final page as a complete import", async (t) => {
  mockApi(t, (url) =>
    url.pathname === "/v1/me"
      ? Response.json(profile)
      : Response.json({
          offset: 0,
          total: 2,
          items: [playlist(0, 1)],
          next: null,
        }),
  );
  await assert.rejects(spotify(authorize).library(signal()), /incomplete page/);
});
