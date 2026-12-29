import { test } from "node:test";
import assert from "node:assert/strict";
import {
  abandon,
  key,
  migrate,
  planned,
  PlaylistMismatch,
  reviewed,
  run,
  start,
  suggest,
  unique,
  type Destination,
} from "../src/transfer.ts";
import { report } from "../src/report.ts";
import { youtube, DetailsUnavailable } from "../src/youtube.ts";

const t1 = { artist: "Öykü", title: "Şehir", uri: "spotify:track:one" };
const t2 = { ...t1, title: "Şehir (Live)", uri: "spotify:track:two" };
const account = { id: "owner", name: "Channel" };
const noop = async () => {};
function setup() {
  const job = start(
    [[t1, t1], [t2]].map((tracks) => ({
      name: "A",
      liked: false,
      tracks,
      skipped: 0,
    })),
  );
  job.account = account;
  job.matches[key(t1)] = {
    choices: [{ id: "v", channel: "Öykü", title: "Şehir" }],
    selected: "v",
  };
  const writes: string[] = [];
  const api: Destination = {
    account: async () => account,
    search: async () => [],
    like: noop,
    create: async () => {
      writes.push("create");
      return "list" + writes.length;
    },
    append: async (id, video) => {
      writes.push(id + "-" + video);
    },
  };
  return { api, job, writes };
}
test("a partly searched job sends only ready lists and never replays verified ones", async () => {
  const { job, api, writes } = setup();
  let verifications = 0;
  api.verify = async (_id, _owner, _name, items) => {
    verifications++;
    assert.deepEqual(items, ["v", "v"]);
  };
  await run(job, api, noop, () => false);
  assert.deepEqual(writes, ["create", "list1-v", "list1-v"]);
  job.matches[key(t2)] = suggest(t2, [
    { title: "Şehir", channel: "Öykü", id: "v" },
  ]);
  assert(!reviewed(job, job.source[1]));
  await run(job, api, noop, () => false);
  assert.equal(verifications, 1);
  assert.equal(writes.length, 3);
  assert.equal(
    unique([{ ...job.source[0], tracks: [t1, { ...t1, album: "Alias" }, t2] }])
      .length,
    2,
  );
});
test("conflicting destination can be left alone without writing more or blocking later lists", async () => {
  const { job, api, writes } = setup();
  job.targets[0] = "changed";
  job.cursors[0] = 1;
  job.matches[key(t2)] = {
    choices: [{ title: t2.title, channel: t2.artist, id: "live" }],
    selected: "live",
  };
  api.verify = async (id) => {
    if (id === "changed") throw new PlaylistMismatch("different");
  };
  await assert.rejects(
    run(job, api, noop, () => false),
    PlaylistMismatch,
  );
  assert.equal(job.conflict, 0);
  assert.deepEqual(writes, []);
  abandon(job);
  await run(job, api, noop, () => false);
  assert.deepEqual(writes, ["create", "list1-live"]);
  assert(!job.verified?.[0]);
  assert(job.verified?.[1]);
  assert.equal(job.skipped?.[0].count, 1);
});
test("legacy duplicate identifiers retain independent decisions and cursors", () => {
  const { job } = setup();
  const first = { ...t1, album: "one" },
    second = { ...t1, album: "two" };
  job.source[0].tracks = [first, second];
  job.matches = {};
  for (const t of [first, second])
    job.matches[JSON.stringify([t.uri, t.title, t.artist, t.album])] = {
      choices: [],
      selected: t.album,
    };
  job.cursors[0] = 1;
  migrate(job);
  assert.deepEqual(planned(job, job.source[0]), ["one", "two"]);
  assert.equal(job.cursors[0], 1);
});
test("album and duration guard automatic selection and rank exact versions", () => {
  const candidate = {
    id: "a",
    title: t1.title,
    channel: t1.artist,
    durationMs: 180000,
    album: "Sea",
  };
  const track = { ...t1, album: "Sea", durationMs: 180500 };
  for (const difference of [
    { durationMs: 200000 },
    { album: "Land" },
    ...["Remix", "Live", "Acoustic", "Sped Up"].map((v) => ({
      title: t1.title + " (" + v + ")",
    })),
  ]) {
    const other = { ...candidate, ...difference, id: "b" };
    assert(suggest(track, [other]).undecided);
    const match = suggest(track, [other, candidate]);
    assert.equal(match.selected, "a");
    assert.equal(match.choices[0].id, "a");
  }
});
test("report quotes multiline fields, neutralizes formulas and includes escaped lookup links", () => {
  const { job } = setup();
  job.source[1].name = ' =cmd,"x"\nline';
  job.source[1].tracks = [{ ...t2, title: "@a&b" }];
  const csv = report(job);
  assert(csv.includes(`"' =cmd,""x""\nline"`));
  assert(csv.includes(`"'@a&b"`));
  assert(csv.includes("https://open.spotify.com/track/two"));
  assert(csv.includes("%40a%26b"));
  assert(!csv.includes("owner"));
});
test("validate paged destination ownership, private status, order and length", async (t) => {
  let privacy = "private";
  t.mock.method(globalThis, "fetch", async (raw: string) => {
    const u = new URL(raw);
    if (u.pathname.endsWith("/playlists"))
      return Response.json({
        items: [
          {
            id: "list",
            snippet: { channelId: "owner", title: "A" },
            status: { privacyStatus: privacy },
          },
        ],
      });
    const position = Number(u.searchParams.has("pageToken"));
    return Response.json({
      items: [
        {
          snippet: { position, resourceId: { videoId: position ? "b" : "a" } },
        },
      ],
      nextPageToken: position ? undefined : "next",
    });
  });
  const api = youtube(async () => "demo");
  const check = (ids: string[]) => api.verify!("list", "owner", "A", ids);
  await check(["a", "b"]);
  for (const ids of [[], ["a"], ["b", "a"], ["a", "b", "c"]])
    await assert.rejects(check(ids), PlaylistMismatch);
  privacy = "public";
  await assert.rejects(check(["a", "b"]), PlaylistMismatch);
});
test("408 keeps pending, 409 can be skipped, and pause during checkpoint cancels the write", async (t) => {
  let status = 408;
  t.mock.method(globalThis, "fetch", async () => Response.json({}, { status }));
  for (status of [408, 409]) {
    const { api, job } = setup();
    api.append = youtube(async () => "test").append;
    await assert.rejects(run(job, api, noop, () => false));
    assert.equal(!!job.pending, status === 408);
    assert.equal(!!job.rejected, status === 409);
  }
  const { api, job, writes } = setup();
  let stop = false;
  await run(
    job,
    api,
    async () => {
      stop = true;
    },
    () => stop,
  );
  assert.deepEqual(writes, []);
  assert(!job.pending);
});
test("preserves search candidates for manual review if details quota stops", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.includes("/search?")
      ? Response.json({
          items: [
            {
              id: { videoId: "x" },
              snippet: { title: t1.title, channelTitle: t1.artist },
            },
          ],
        })
      : Response.json(
          { error: { errors: [{ reason: "quotaExceeded" }] } },
          { status: 403 },
        ),
  );
  await assert.rejects(
    youtube(async () => "test").search({ ...t1, durationMs: 200000 }),
    (e) => e instanceof DetailsUnavailable && e.choices[0].id === "x",
  );
});

test("pause interrupts YouTube reads without cancelling an issued write", async (t) => {
  const pause = new AbortController();
  const api = youtube(async () => "demo", undefined, pause.signal);
  let count = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, opts: RequestInit) => {
      count++;
      if (opts.method === "POST") {
        pause.abort();
        assert.equal(opts.signal?.aborted, false);
        return Response.json({ id: "created" });
      }
      throw Error("Unexpected request");
    },
  );
  assert.equal(await api.create("Demo"), "created");
  await assert.rejects(api.search(t1), { name: "AbortError" });
  assert.equal(count, 1);
});

test("a write timeout keeps the unresolved checkpoint and never retries automatically", async (t) => {
  const { job, api } = setup();
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async () => {
    attempts++;
    throw new DOMException("Test timeout", "TimeoutError");
  });
  api.append = youtube(async () => "demo").append;
  await assert.rejects(
    run(job, api, noop, () => false),
    /did not confirm/,
  );
  assert.deepEqual(job.pending, { list: 0, index: 0, create: false });
  await assert.rejects(
    run(job, api, noop, () => false),
    /unconfirmed/,
  );
  assert.equal(attempts, 1);
});
