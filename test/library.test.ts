import { test } from "node:test";
import assert from "node:assert/strict";
import {
  browse,
  defaultLibrary,
  inspectSelection,
  toggleResults,
  pageSize,
} from "../src/library.ts";
import { Decisions } from "../src/decisions.ts";
import { key, start } from "../src/transfer.ts";
import type { Collection, Track } from "../src/archive.ts";

const t: Track = { title: "İlk Işık", artist: "Güneş", album: "Yaz" };
const song: Track = { title: "Sunset", artist: "Kıyı" };
const list = (name: string, tracks: Track[], liked = false): Collection => ({
  name,
  tracks,
  liked,
  skipped: 0,
});
test("find playlist and track terms together, retain positions, likes and locked choices", () => {
  const job = start([
    list("Müzik 10", [t, song]),
    list("Müzik 2", [song]),
    list("Old", [t]),
    list("Liked", [t], true),
  ]);
  job.targets[2] = "started";
  const options = { ...defaultLibrary(), query: "muzik gunes isik" };
  assert.deepEqual(browse(job, new Set(), options).visible, [0]);
  assert.deepEqual(toggleResults(job, [1, 2, 3], options), [0, 1, 2, 3]);
  assert.deepEqual(toggleResults(job, [0, 1, 2, 3], options), [1, 2, 3]);
  assert.deepEqual(toggleResults(job, [0, 1, 2], defaultLibrary()), [2]);
  assert.deepEqual(
    browse(job, new Set(), { ...defaultLibrary(), order: "name" }).visible,
    [1, 0, 2],
  );
  assert.deepEqual(
    browse(job, new Set([1, 3]), { ...defaultLibrary(), order: "selected" })
      .visible,
    [1],
  );
  assert.deepEqual(toggleResults(job, [1, 2, 3], options, true), [0, 2, 3]);
  assert.deepEqual(toggleResults(job, [1, 2], options, true), [0, 2]);
  assert.equal(job.source[0].name, "Müzik 10");
});
test("pages are bounded, filtering and selecting span pages without mutating the source", () => {
  const job = start(
    Array.from({ length: 101 }, (_, i) =>
      list("Group " + i, i === 75 ? [t, song] : [t]),
    ),
  );
  const options = { order: "largest", query: "group", page: 0 };
  const page = browse(job, new Set(), options);
  assert.equal(page.visible.length, pageSize);
  assert.equal(page.visible[0], 75);
  assert.equal(page.pages, 5);
  assert.equal(browse(job, new Set(), { ...options, page: 12 }).page, 4);
  assert.deepEqual(
    toggleResults(job, [], options),
    job.source.map((_, i) => i),
  );
  assert.equal(job.source[0].name, "Group 0");
});
test("selection distinguishes repeated entries from different recordings and never deduplicates output", () => {
  const source = [
    list("A", [t, song, t]),
    list("B", [{ ...t }, { ...t, album: "Different" }]),
    { ...list("C", []), loaded: false },
  ];
  source[0].skipped = 2;
  const summary = inspectSelection(source, {
    [key(t)]: { selected: "x", choices: [] },
  });
  assert.equal(summary.total, 5);
  assert.equal(summary.distinct, 3);
  assert.equal(summary.cached, 1);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.unloaded, 1);
  assert.equal(summary.repeats, 2);
  assert.deepEqual(
    summary.find("isik", true).map((row) => [row.list.name, row.position]),
    [
      ["A", 1],
      ["A", 3],
      ["B", 1],
    ],
  );
  assert.equal(summary.find("different", false).length, 1);
  assert.equal(source[0].tracks.length, 3);
});
test("bulk skip undoes and redoes in one action, protecting locked keys and invalid recordings", () => {
  const job = start([]),
    edits = new Decisions(),
    locked = new Set(["c"]);
  const choices = [
    { id: "one", title: "A", channel: "A" },
    { id: "two", title: "B", channel: "B" },
  ];
  for (const id of ["a", "b", "c"])
    job.matches[id] = { selected: "", undecided: true, choices };
  edits.edit(job, locked, ["a", "b", "c"], "");
  assert.equal(job.matches.c.undecided, true);
  assert.equal(job.matches.b.undecided, false);
  edits.move(job, locked, false);
  assert.equal(job.matches.b.undecided, true);
  edits.move(job, locked, true);
  assert.equal(job.matches.a.undecided, false);
  edits.move(job, locked, false);
  edits.edit(job, locked, ["a"], "invalid");
  assert.equal(job.matches.a.selected, "");
  edits.edit(job, locked, ["a"], "one");
  assert.equal(edits.canRedo, false);
  locked.add("a");
  edits.move(job, locked, false);
  assert.equal(job.matches.a.selected, "one");
  assert.equal(edits.canUndo, false);
});
