import test from "node:test";
import assert from "node:assert/strict";
import {
  start,
  run,
  connect,
  key,
  suggest,
  unique,
  RejectedWrite,
  type Destination,
} from "../src/transfer.ts";
import { youtube } from "../src/youtube.ts";
const track = { title: "Hayal", artist: "Güneş" };
const account = { id: "a", name: "Sample" };
function setup() {
  const job = start(
    [false, true].map((liked) => ({
      name: "Test",
      liked,
      tracks: [track, track],
      skipped: 0,
    })),
  );
  const calls: string[] = [];
  const api: Destination = {
    account: async () => account,
    search: async () => [],
    create: async () => {
      calls.push("create");
      return "PL";
    },
    append: async (p, v) => {
      calls.push(p + v);
    },
    like: async (v) => {
      calls.push("like" + v);
    },
  };
  job.matches[key(track)] = suggest(track, [
    { id: "v", title: "Hayal", channel: "Güneş - Topic" },
  ]);
  return { job, api, calls };
}
test("conservative match skips ambiguous or different versions", () => {
  const candidate = { id: "X", title: "Hayal", channel: "Güneş" };
  assert.equal(suggest(track, [candidate, candidate]).selected, "");
  assert.equal(
    suggest(track, [{ ...candidate, title: "Hayal (Live)" }]).selected,
    "",
  );
  assert.equal(
    suggest(track, [{ ...candidate, channel: "Cover" }]).selected,
    "",
  );
  assert.equal(unique(setup().job.source).length, 1);
});
test("pause and resume in order without duplicating playlist or likes", async () => {
  const { job, api, calls } = setup();
  await connect(job, api);
  await run(
    job,
    api,
    async () => {},
    () => calls.length >= 2,
  );
  assert.deepEqual(calls, ["create", "PLv"]);
  await run(
    structuredClone(job),
    api,
    async () => {},
    () => false,
  );
  assert.deepEqual(calls, ["create", "PLv", "PLv", "likev"]);
});
test("mismatched account or failed checkpoint stops before remote write", async () => {
  const { job, api, calls } = setup();
  await connect(job, api);
  await assert.rejects(
    run(
      job,
      { ...api, account: async () => ({ ...account, id: "b" }) },
      async () => {},
      () => false,
    ),
    /changed/,
  );
  await assert.rejects(
    run(
      job,
      api,
      async () => {
        throw Error("Disk");
      },
      () => false,
    ),
    /Disk/,
  );
  assert.equal(calls.length, 0);
});
test("ambiguous writes block replay, explicit rejection allows retry", async () => {
  for (const error of [Error("lost connection"), new RejectedWrite("quota")]) {
    const { job, api } = setup();
    await connect(job, api);
    await assert.rejects(
      run(
        job,
        {
          ...api,
          append: async () => {
            throw error;
          },
        },
        async () => {},
        () => false,
      ),
    );
    assert.equal(!!job.pending, !(error instanceof RejectedWrite));
    if (job.pending)
      await assert.rejects(
        run(
          job,
          api,
          async () => {},
          () => false,
        ),
        /unconfirmed/,
      );
  }
});
test("YouTube adapter sends scoped calls and private playlists", async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://youtube.googleapis.com");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    const op = u.pathname.split("/v3/")[1];
    seen.push(op);
    if (op === "playlists") {
      assert.deepEqual(JSON.parse(String(opts.body)), {
        snippet: { title: "Sample" },
        status: { privacyStatus: "private" },
      });
      return Response.json({ id: "playlist" });
    }
    if (op === "playlistItems")
      return Response.json(
        { error: { errors: [{ reason: "quotaExceeded" }] } },
        { status: 403 },
      );
    if (op === "videos/rate")
      assert.equal(u.searchParams.get("rating"), "like");
    return new Response(null, { status: 204 });
  });
  const api = youtube(async () => "synthetic");
  assert.equal(await api.create("Sample"), "playlist");
  await assert.rejects(api.append("playlist", "x"), /limit reached/);
  await api.like("x");
  assert.deepEqual(seen, ["playlists", "playlistItems", "videos/rate"]);
});
import { ItemRejected, resolveWrite } from "../src/transfer.ts";
test("rejected item can be skipped and remaining actions continue", async () => {
  const { job, api, calls } = setup();
  await connect(job, api);
  await assert.rejects(
    run(
      job,
      {
        ...api,
        append: async () => {
          throw new ItemRejected("removed");
        },
      },
      async () => {},
      () => false,
    ),
  );
  assert.equal(job.rejected?.index, 0);
  resolveWrite(job, "skip");
  await run(
    job,
    api,
    async () => {},
    () => false,
  );
  assert.deepEqual(calls, ["create", "PLv", "likev"]);
  assert.equal(job.skipped?.[0].count, 1);
});
test("recover confirmed creates and items without replaying them", async () => {
  const { job, api, calls } = setup();
  await connect(job, api);
  job.pending = { list: 0, index: 0, create: true };
  resolveWrite(job, "applied", "PL");
  job.pending = { list: 0, index: 0, create: false };
  resolveWrite(job, "applied");
  await run(
    job,
    api,
    async () => {},
    () => false,
  );
  assert.deepEqual(calls, ["PLv", "likev"]);
});
test("expired authorization is invalidated and no pending write is left", async (t) => {
  let invalidated = false;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: {} }, { status: 401 }),
  );
  const api = youtube(
    async () => "synthetic",
    async () => {
      invalidated = true;
    },
  );
  await assert.rejects(api.like("v"), RejectedWrite);
  assert(invalidated);
});
