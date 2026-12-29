import { fold, haystack } from "./search.ts";
import type { Collection, Track } from "./archive.ts";
import { key, started, type Transfer } from "./transfer.ts";

const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
export const size = (list: Collection) =>
  list.loaded === false ? list.size : list.tracks.length;
export type LibraryOptions = { query: string; order: string; page: number };
export const defaultLibrary = (): LibraryOptions => ({
  query: "",
  order: "original",
  page: 0,
});
export const pageSize = 24;

export function browse(
  job: Transfer,
  selected: Set<number>,
  options: LibraryOptions,
) {
  const { query, order } = options;
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const ids: number[] = [],
    likes: number[] = [],
    editable: number[] = [];
  for (const [i, list] of job.source.entries()) {
    if (list.liked) {
      likes.push(i);
      continue;
    }
    if (order === "selected" && !selected.has(i)) continue;
    if (terms.length) {
      const name = fold(list.name);
      const rest = terms.filter((term) => !name.includes(term));
      if (
        rest.length &&
        !list.tracks.some((track) =>
          rest.every((term) => haystack(track).includes(term)),
        )
      )
        continue;
    }
    ids.push(i);
    if (!started(job, i)) editable.push(i);
  }
  if (order === "name")
    ids.sort((a, b) =>
      collator.compare(job.source[a].name, job.source[b].name),
    );
  if (order === "largest")
    ids.sort(
      (a, b) => (size(job.source[b]) ?? -1) - (size(job.source[a]) ?? -1),
    );
  const pages = Math.ceil(ids.length / pageSize);
  const page = Math.min(options.page, Math.max(0, pages - 1));
  return {
    page,
    pages,
    likes,
    editable,
    total: ids.length,
    visible: ids.slice(page * pageSize, (page + 1) * pageSize),
    clear: editable.length > 0 && editable.every((i) => selected.has(i)),
  };
}

// Always return source order. Sorting or paging the gallery never changes a transfer.
export function toggleResults(
  job: Transfer,
  chosen: number[],
  options: LibraryOptions,
  only = false,
) {
  const selected = new Set(chosen);
  const { editable, clear } = browse(job, selected, options);
  if (only && editable.length) {
    const hits = new Set(editable);
    return job.source.flatMap((list, i) =>
      started(job, i) || (list.liked ? selected.has(i) : hits.has(i))
        ? [i]
        : [],
    );
  }
  for (const i of editable) {
    if (clear) selected.delete(i);
    else selected.add(i);
  }
  return job.source.flatMap((_, i) =>
    selected.has(i) || started(job, i) ? [i] : [],
  );
}

export function inspectSelection(
  lists: Collection[],
  matches: Transfer["matches"],
) {
  const frequencies = new Map<string, number>();
  const entries: {
    track: Track;
    list: Collection;
    position: number;
    id: string;
  }[] = [];
  let skipped = 0,
    unloaded = 0,
    cached = 0;
  for (const list of lists) {
    if (list.loaded === false) {
      unloaded++;
      continue;
    }
    skipped += list.skipped;
    list.tracks.forEach((track, i) => {
      const id = key(track);
      const count = frequencies.get(id) ?? 0;
      if (!count && matches[id]) cached++;
      frequencies.set(id, count + 1);
      entries.push({ list, track, position: i + 1, id });
    });
  }
  return {
    skipped,
    unloaded,
    cached,
    total: entries.length,
    distinct: frequencies.size,
    repeats: entries.length - frequencies.size,
    find(query: string, repeatedOnly: boolean) {
      const terms = fold(query).split(/\s+/).filter(Boolean);
      return entries.filter(
        ({ id, track }) =>
          (!repeatedOnly || frequencies.get(id)! > 1) &&
          terms.every((term) => haystack(track).includes(term)),
      );
    },
  };
}
