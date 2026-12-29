import { test } from "node:test";
import assert from "node:assert/strict";
import type { Collection, Track } from "../src/archive.ts";
import { compare, matchStatus, renderReview } from "../src/review.ts";
import { key, start, unique, type Match } from "../src/transfer.ts";

const track = (title: string, extra: Partial<Track> = {}): Track => ({
  title,
  artist: "Artist",
  ...extra,
});
const list = (name: string, tracks: Track[], skipped = 0): Collection => ({
  name,
  liked: false,
  tracks,
  skipped,
});
const video = (id: string, title = "Song", channel = "Artist") => ({
  id,
  title,
  channel,
});
function render(
  source: Collection[],
  matches: [Track, Match][] = [],
  extra: Partial<Parameters<typeof renderReview>[0]> = {},
) {
  const job = start(source);
  for (const [t, match] of matches) job.matches[key(t)] = match;
  return renderReview({
    job,
    all: unique(source),
    locked: new Set(),
    demo: false,
    busy: false,
    filter: "",
    query: "",
    page: 0,
    ...extra,
  });
}
const rows = (html: string) =>
  [...html.matchAll(/<strong dir="auto">(.*?)<\/strong>/g)].map((m) => m[1]);

const [a, b, c, d, e] = ["A1", "B2", "C3", "D4", "E5"].map((t) => track(t));
const five = [list("Mix", [a, b, c, d, e])];
const states: [Track, Match][] = [
  [a, { choices: [video("va")], selected: "va" }],
  [b, { choices: [video("vb")], selected: "", undecided: true }],
  [c, { choices: [video("vc")], selected: "" }],
  [d, { choices: [], selected: "" }],
];

test("each status filter shows its own tracks", () => {
  for (const [filter, expected] of [
    ["", ["A1", "B2", "C3", "D4", "E5"]],
    ["missing", ["B2", "C3", "D4", "E5"]],
    ["matched", ["A1"]],
    ["review", ["B2"]],
    ["skipped", ["C3"]],
    ["none", ["D4"]],
    ["waiting", ["E5"]],
  ] as const) {
    const { html } = render(five, states, { filter });
    assert.deepEqual(rows(html), expected, filter);
    assert.equal(html.includes('data-act="reset-review"'), Boolean(filter));
    assert.match(html, new RegExp(`<option value="${filter}" selected>`));
  }
  assert.equal(matchStatus(undefined), "waiting");
});

test("filtered rows keep their index into every unique track", () => {
  const { html } = render(five, states, { filter: "skipped" });
  assert.match(html, /data-match="2"/);
  assert.doesNotMatch(html, /data-match="0"/);
});

test("search ignores accents and spans title, artist and album", () => {
  const source = [
    list("Mix", [
      track("Şehir Işığı", { artist: "Öykü", album: "İlk Gece" }),
      track("Don’t Go", { artist: "AC/DC" }),
      track("Other"),
    ]),
  ];
  const find = (query: string) => rows(render(source, [], { query }).html);
  assert.deepEqual(find("sehir isigi"), ["Şehir Işığı"]);
  assert.deepEqual(find("  OYKU ilk "), ["Şehir Işığı"]);
  assert.deepEqual(find("IŞIĞI"), ["Şehir Işığı"]);
  assert.deepEqual(find("dont acdc"), ["Don’t Go"]);
  assert.deepEqual(find("don't"), ["Don’t Go"]);
  assert.deepEqual(find("sehir other"), []);
});

test("pages clamp and large lists stay bounded", () => {
  const many = [
    list(
      "Big",
      Array.from({ length: 5001 }, (_, i) => track("Song " + i)),
    ),
  ];
  const last = render(many, [], { page: 9999 });
  assert.equal(last.page, 500);
  assert.deepEqual(rows(last.html), ["Song 5000"]);
  assert.match(last.html, /data-act="prev"/);
  assert.doesNotMatch(last.html, /data-act="next"/);
  const first = render(many, [], { page: -3 });
  assert.equal(first.page, 0);
  assert.equal(rows(first.html).length, 10);
  assert.equal(render(many, [], { query: "zzz", page: 4 }).page, 0);
});

test("usage lists the included playlists and entries a choice affects", () => {
  const source = [
    list("Road", [a, b, a]),
    list("Gym", [a], 2),
    list("Excluded", [a]),
  ];
  const job = start(source);
  job.excluded = [2];
  const { html } = renderReview({
    job,
    all: [a],
    locked: new Set(),
    demo: false,
    busy: false,
    filter: "",
    query: "",
    page: 0,
  });
  assert.match(html, /3 entries in 2 collections/);
  assert.match(html, /Tracks 1, 3/);
  assert.match(html, /1 entry</);
  assert.doesNotMatch(html, /Excluded/);
});

test("comparison states known differences and leaves unknowns out", () => {
  const source = track("Song", { durationMs: 180000, album: "First" });
  const texts = (extra: object) =>
    compare(source, { ...video("x"), ...extra }).map((f) => f.text);
  assert.deepEqual(texts({}), ["Channel has the artist’s name"]);
  assert.deepEqual(
    texts({
      title: "Song (Live)",
      channel: "Fan",
      durationMs: 192000,
      album: "Second",
    }),
    [
      "12 s longer",
      "Title adds “live”",
      "Channel name differs from the artist",
      "Album: Second",
    ],
  );
  assert.deepEqual(
    texts({ channel: "Artist - Topic", durationMs: 180400, album: "First" }),
    [
      "About the same length",
      "Channel has the artist’s name",
      "Same album listed",
    ],
  );
  assert.equal(
    compare(track("Song (Remix)"), video("x"))[0].text,
    "Title leaves out “remix”",
  );
});

test("locked and busy states disable choices, sample has no links", () => {
  const disabled = /data-match="0" disabled/;
  assert.doesNotMatch(render(five, states).html, disabled);
  assert.match(render(five, states, { busy: true }).html, disabled);
  const locked = render(five, states, { locked: new Set([key(a)]) }).html;
  assert.match(locked, disabled);
  assert.match(locked, /Locked because/);
  assert.match(render(five, states).html, /watch\?v=va/);
  assert.doesNotMatch(render(five, states, { demo: true }).html, /href=/);
});

test("untrusted text is escaped", () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const t = track(evil, { artist: evil, album: evil });
  const { html } = render(
    [list(evil, [t, t])],
    [
      [
        t,
        {
          choices: [{ ...video(evil, evil, evil), album: evil + "2" }],
          selected: "",
          undecided: true,
        },
      ],
    ],
    { query: '"><img' },
  );
  assert.equal(rows(html).length, 1);
  assert.doesNotMatch(html, /<img/);
});
