import type { Collection, Track } from "./archive.ts";

// Positions refer to the original order, including repeated tracks.
export type Guide = {
  marks: ("added" | "skipped" | null)[];
  history: number[];
};

export function musicSearch(track: Track) {
  if (track.videoId)
    return (
      "https://music.youtube.com/watch?v=" + encodeURIComponent(track.videoId)
    );
  const params = new URLSearchParams({ q: track.artist + " " + track.title });
  return "https://music.youtube.com/search?" + params;
}

export function guidePosition(lists: Collection[], guide: Guide) {
  const total = lists.reduce((n, list) => n + list.tracks.length, 0);
  const skipped = guide.marks.filter((mark) => mark === "skipped").length;
  const added = guide.history.length - skipped;
  const firstGap = guide.marks.findIndex((mark) => !mark);
  const index = firstGap < 0 ? guide.marks.length : firstGap;
  let offset = index;
  for (const [i, list] of lists.entries()) {
    if (offset < list.tracks.length)
      return { added, skipped, total, index, current: { list, i, offset } };
    offset -= list.tracks.length;
  }
  return { added, skipped, total, index };
}

export function markTrack(
  lists: Collection[],
  guide: Guide,
  mark: "added" | "skipped",
) {
  const { current, index } = guidePosition(lists, guide);
  if (!current) return;
  guide.marks[index] = mark;
  guide.history.push(index);
}

export function undoMark(guide: Guide) {
  const last = guide.history.pop();
  if (last !== undefined) guide.marks[last] = null;
}

export function revisitSkipped(guide: Guide) {
  guide.history = guide.history.filter((i) => guide.marks[i] === "added");
  guide.marks = guide.marks.map((mark) => (mark === "added" ? mark : null));
}
