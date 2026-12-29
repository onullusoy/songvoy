import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { appleMusic } from "../src/apple-music.ts";
import { ItemRejected, PlaylistMismatch, RejectedWrite } from "../src/transfer.ts";

const origin = "https://api.music.apple.com";
const playlists = "/v1/me/library/playlists";
const target = playlists + "/p.one";
const trackPath = target + "/tracks";
const session = "fixture-session";

function adapter(signal = new AbortController().signal, sessionId = session) {
  return appleMusic("developer-fixture", "user-fixture", signal, sessionId);
}

function list(id = "p.one", attributes: object = {}) {
  return {
    type: "library-playlists",
    id,
    attributes: { name: "Gece", isPublic: false, canEdit: true, ...attributes },
  };
}

function song(id?: string) {
  return {
    id: "i.library",
    type: "library-songs",
    attributes: {
      name: "Şarkı",
      artistName: "Öykü",
      albumName: "Şehir",
      durationInMillis: 190_000,
      playParams: { catalogId: id },
    },
  };
}

function page(data: unknown[], next?: string) {
  return Response.json({ data, next });
}

function mockApi(
  t: TestContext,
  handle: (url: URL, init: RequestInit) => Response | Promise<Response>,
) {
  return t.mock.method(globalThis, "fetch", async (input: URL, init: RequestInit) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    assert.equal(url.origin, origin);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.equal(headers.get("Authorization"), "Bearer developer-fixture");
    assert.equal(
      headers.get("Music-User-Token"),
      url.pathname.startsWith("/v1/me/") ? "user-fixture" : null,
    );
    assert.ok(init.signal instanceof AbortSignal);
    return handle(url, init);
  });
}

test("validates the session storefront and searches the catalog with developer authorization", async (t) => {
  const search = mockApi(t, (url, init) => {
    assert.equal(init.method, "GET");
    if (url.pathname === "/v1/me/storefront")
      return page([{ type: "storefronts", id: "tr" }]);
    assert.equal(url.pathname, "/v1/catalog/tr/search");
    assert.equal(url.searchParams.get("term"), "Öykü Şarkı & Dans");
    assert.equal(url.searchParams.get("types"), "songs");
    assert.equal(url.searchParams.get("limit"), "5");
    const { attributes } = song();
    return Response.json({
      results: { songs: { data: [{ id: "100", attributes, type: "songs" }] } },
    });
  });
  const api = adapter();
  assert.deepEqual(await api.account(), { id: session, name: "Apple Music" });
  assert.deepEqual(await api.search({ title: "Şarkı & Dans", artist: "Öykü" }), [
    { id: "100", title: "Şarkı", channel: "Öykü", album: "Şehir", durationMs: 190_000 },
  ]);
  assert.equal(search.mock.callCount(), 2);
});

test("preserves playlist track order and duplicates across library pages", async (t) => {
  const read = mockApi(t, (url, init) => {
    assert.equal(init.method, "GET");
    const offset = url.searchParams.get("offset");
    if (url.pathname === playlists)
      return offset ? page([list("p.two")]) : page([list()], playlists + "?offset=1");
    if (url.pathname === trackPath && !offset)
      return page([song("32"), { type: "library-music-videos" }], trackPath + "?offset=2&extra=ignore");
    if (url.pathname === trackPath) {
      assert.equal(offset, "2");
      assert.equal(url.searchParams.has("extra"), false);
      return page([song(), song("32"), { type: "library-songs" }]);
    }
    assert.equal(url.pathname, playlists + "/p.two/tracks");
    return page([]);
  });
  const [first, second] = await adapter().readPlaylists();
  assert.equal(first.name, "Gece");
  assert.equal(first.sourceId, "p.one");
  assert.equal(first.liked, false);
  assert.equal(first.size, 5);
  assert.equal(first.skipped, 2);
  assert.deepEqual(first.reasons, { unsupported: 1, malformed: 1 });
  assert.deepEqual(first.tracks.map(({ uri }) => uri), [
    "apple-music:song:32",
    undefined,
    "apple-music:song:32",
  ]);
  assert.deepEqual(second.tracks, []);
  assert.equal(read.mock.callCount(), 5);
});

test("rejects foreign, wrong-resource and nonadvancing cursors", async (t) => {
  for (const next of [
    "https://example.test" + playlists + "?offset=1",
    target + "?offset=1",
    playlists + "?offset=0",
    playlists + "?offset=1&offset=2",
    "https://name@" + new URL(origin).host + playlists + "?offset=1",
  ]) {
    await t.test(next, async (sub) => {
      const read = mockApi(sub, () => page([list()], next));
      await assert.rejects(adapter().readPlaylists(), /invalid pagination/);
      assert.equal(read.mock.callCount(), 1);
    });
  }
});

test("creates private playlists, appends catalog songs, and disallows ratings and unchecked targets", async (t) => {
  const write = mockApi(t, (url, init) => {
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("Content-Type"), "application/json");
    const payload: unknown = JSON.parse(String(init.body));
    if (url.pathname === playlists) {
      assert.deepEqual(payload, { attributes: { name: "Gece", isPublic: false } });
      return Response.json({ data: [list()] }, { status: 201 });
    }
    assert.equal(url.pathname, trackPath);
    assert.deepEqual(payload, { data: [{ id: "100", type: "songs" }] });
    return new Response(null, { status: 204 });
  });
  const api = adapter();
  await assert.rejects(api.append("p.one", "100"), RejectedWrite);
  const id = await api.create("Gece");
  assert.equal(id, "p.one");
  await api.append(id, "100");
  await assert.rejects(api.append(id, "not-a-catalog-song"), ItemRejected);
  await assert.rejects(api.like("100"), RejectedWrite);
  assert.equal(write.mock.callCount(), 2);
});

test("leaves uncertain mutations unconfirmed and never retries a write", async (t) => {
  let outcome: Response | undefined;
  const write = mockApi(t, () => {
    if (!outcome) throw new TypeError("fixture connection loss");
    return outcome;
  });
  const api = adapter();
  await assert.rejects(api.create("Gece"), /did not confirm the change/);
  outcome = new Response(null, { status: 500 });
  await assert.rejects(api.create("Gece"), /did not confirm the change/);
  outcome = new Response(null, { status: 429 });
  await assert.rejects(api.create("Gece"), RejectedWrite);
  outcome = Response.json({ data: [list("p.one", { isPublic: true })] }, { status: 201 });
  await assert.rejects(api.create("Gece"), /did not confirm creation/);
  await assert.rejects(api.append("p.one", "100"), RejectedWrite);
  assert.equal(write.mock.callCount(), 4);
});

test("locates exact-title private targets and verifies session, privacy and song sequence", async (t) => {
  let metadata = list();
  let match = "31";
  const fetch = mockApi(t, (url) => {
    if (url.pathname === playlists)
      return page([list(), list("p.public", { isPublic: true }), list("p.read-only", { canEdit: false }), list("p.other", { name: "Elsewhere" })]);
    if (url.pathname === target) return page([metadata]);
    if (url.pathname === trackPath)
      return url.searchParams.has("offset")
        ? page([song("32")])
        : page([song()], trackPath + "?offset=1");
    assert.equal(url.pathname, "/v1/me/library/songs/i.library/catalog");
    return match ? page([{ id: match, type: "songs" }]) : page([]);
  });
  const api = adapter();
  assert.deepEqual(await api.listTargets("Gece"), [{ id: "p.one", name: "Gece" }]);
  await assert.rejects(adapter(undefined, "another-session").checkTarget("p.one", session, "Gece"), PlaylistMismatch);
  assert.equal(fetch.mock.callCount(), 1);
  await api.verify("p.one", session, "Gece", ["31", "32"]);
  await assert.rejects(api.verify("p.one", session, "Gece", ["32", "31"]), PlaylistMismatch);
  await assert.rejects(api.verify("p.one", session, "Gece", ["31", "32", "99"]), PlaylistMismatch);
  match = "";
  await assert.rejects(api.verify("p.one", session, "Gece", ["31", "32"]), PlaylistMismatch);
  metadata = list("p.one", { isPublic: undefined });
  await assert.rejects(api.checkTarget("p.one", session, "Gece"), PlaylistMismatch);
  await assert.rejects(api.append("p.one", "100"), RejectedWrite);
});

test("cancels reads and lets an in-flight write settle", async (t) => {
  let controller = new AbortController();
  let reading = true;
  const fetch = mockApi(t, (_url, init) => {
    controller.abort();
    assert.equal(init.signal!.aborted, reading);
    return reading
      ? page([list()], playlists + "?offset=1")
      : Response.json({ data: [list()] }, { status: 201 });
  });
  await assert.rejects(adapter(controller.signal).readPlaylists(), { name: "AbortError" });
  await assert.rejects(adapter(controller.signal).create("Gece"), RejectedWrite);
  assert.equal(fetch.mock.callCount(), 1);

  reading = false;
  controller = new AbortController();
  const api = adapter(controller.signal);
  assert.equal(await api.create("Gece"), "p.one");
  assert.equal(controller.signal.aborted, true);
  assert.equal(fetch.mock.callCount(), 2);
});
