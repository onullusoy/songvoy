import { test } from "node:test";
import assert from "node:assert/strict";
import {
  guidePosition,
  markTrack,
  musicSearch,
  revisitSkipped,
  undoMark,
  type Guide,
} from "../src/guide.ts";
import { report } from "../src/report.ts";
import { start } from "../src/transfer.ts";

const track = { title: "Dağ & Deniz? #1", artist: "A+B" };
const list = {
  name: "After hours",
  liked: false,
  skipped: 0,
  tracks: [track, track],
};
const lists = [list, { ...list, liked: true, tracks: [track] }];
const fresh = (): Guide => ({ marks: [], history: [] });

test("manual progress follows occurrences across repeated names, skips and undo", () => {
  const guide = fresh();
  assert.equal(guidePosition(lists, guide).current?.offset, 0);
  markTrack(lists, guide, "skipped");
  markTrack(lists, guide, "added");
  markTrack(lists, guide, "skipped");
  markTrack(lists, guide, "added");
  assert.deepEqual(guide.history, [0, 1, 2]);
  assert.equal(guidePosition(lists, guide).current, undefined);
  revisitSkipped(guide);
  assert.deepEqual(guide.history, [1]);
  assert.equal(guidePosition(lists, guide).current?.offset, 0);
  markTrack(lists, guide, "added");
  assert.equal(guidePosition(lists, guide).current?.list.liked, true);
  undoMark(guide);
  assert.deepEqual(guide.marks, [null, "added", null]);
  undoMark(guide);
  undoMark(guide);
  assert.equal(guidePosition(lists, guide).added, 0);
});

test("manual reports preserve order, ignore API matches and escape query data", () => {
  const guide = fresh();
  markTrack(lists, guide, "added");
  markTrack(lists, guide, "skipped");
  const job = start([list, { ...list, name: "Excluded" }, lists[1]]);
  job.excluded = [1];
  const csv = report(job, guide);
  assert.doesNotMatch(csv, /Excluded|Verified/);
  assert.match(csv, /Marked done.*\r\n.*Skipped.*\r\n.*Waiting/);
  const url = new URL(musicSearch(track));
  assert.equal(url.origin, "https://music.youtube.com");
  assert.equal(url.pathname, "/search");
  assert.deepEqual([...url.searchParams], [["q", "A+B Dağ & Deniz? #1"]]);
  assert(csv.includes(url.href));
});
