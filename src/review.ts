import { fold, haystack } from "./search.ts";
import { esc } from "./art.ts";
import type { Track } from "./archive.ts";
import {
  included,
  key,
  started,
  type Candidate,
  type Match,
  type Transfer,
} from "./transfer.ts";

export type ReviewStatus =
  | "review"
  | "skipped"
  | "none"
  | "waiting"
  | "matched";
export type ReviewOptions = {
  job: Transfer;
  all: Track[];
  locked: Set<string>;
  demo: boolean;
  busy: boolean;
  filter: string;
  query: string;
  page: number;
};
export const PAGE_SIZE = 10;
const MAX_LISTS = 6;
const MAX_POSITIONS = 6;
const labels: Record<ReviewStatus, string> = {
  review: "Needs review",
  skipped: "Skipped",
  none: "No results",
  waiting: "Waiting",
  matched: "Matched",
};
const statuses = Object.keys(labels) as ReviewStatus[];

export function matchStatus(match?: Match): ReviewStatus {
  if (!match) return "waiting";
  if (match.undecided) return "review";
  if (match.selected) return "matched";
  return match.choices.length ? "skipped" : "none";
}

const count = (n: number, one: string, many = one + "s") =>
  n.toLocaleString("en") + " " + (n === 1 ? one : many);
function clock(ms: number) {
  const s = Math.round(ms / 1000);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor(s / 60) % 60;
  return (
    (hours ? hours + ":" + String(minutes).padStart(2, "0") : minutes) +
    ":" +
    String(s % 60).padStart(2, "0")
  );
}

const versions: [string, RegExp][] = [
  ["live", /\blive\b/],
  ["acoustic", /\bacoustic\b/],
  ["remix", /\bremix\b/],
  ["remaster", /\bremaster(ed)?\b/],
  ["instrumental", /\binstrumental\b/],
  ["karaoke", /\bkaraoke\b/],
  ["cover", /\bcover\b/],
  ["demo", /\bdemo\b/],
  ["edit", /\bedit\b/],
  ["extended", /\bextended\b/],
  ["sped up", /\b(sped|speed) up\b/],
  ["slowed", /\bslowed\b/],
  ["nightcore", /\bnightcore\b/],
];
export type Fact = { text: string; differs: boolean };
/** Observable differences only. Unknown metadata never becomes a claim. */
export function compare(track: Track, candidate: Candidate): Fact[] {
  const facts: Fact[] = [];
  const add = (text: string, differs: boolean) => facts.push({ text, differs });
  if (track.durationMs && candidate.durationMs) {
    const gap = candidate.durationMs - track.durationMs;
    const seconds = Math.round(Math.abs(gap) / 1000);
    if (seconds <= 1) add("About the same length", false);
    else
      add(
        (seconds < 60 ? seconds + " s" : clock(seconds * 1000)) +
          (gap > 0 ? " longer" : " shorter"),
        true,
      );
  }
  const title = fold(track.title),
    context = fold([track.title, track.artist, track.album || ""].join("\n")),
    video = fold(candidate.title);
  for (const [name, pattern] of versions) {
    if (pattern.test(video) && !pattern.test(context))
      add(`Title adds “${name}”`, true);
    else if (pattern.test(title) && !pattern.test(video))
      add(`Title leaves out “${name}”`, true);
  }
  const artist = fold(track.artist).trim(),
    channel = fold(candidate.channel)
      .replace(/ - topic$/, "")
      .trim();
  if (artist && channel) {
    if (artist === channel) add("Channel has the artist’s name", false);
    else if (artist.split(", ").includes(channel))
      add("Channel is named in the artist credit", false);
    else add("Channel name differs from the artist", true);
  }
  if (track.album && candidate.album) {
    const same = fold(track.album).trim() === fold(candidate.album).trim();
    add(same ? "Same album listed" : "Album: " + candidate.album, !same);
  }
  return facts;
}
function factLine(facts: Fact[]) {
  return facts.length
    ? `<ul class="facts">${facts.map((f) => `<li${f.differs ? ' class="differs"' : ""}>${esc(f.text)}</li>`).join("")}</ul>`
    : "";
}

type Use = { list: number; total: number; positions: number[] };
function usage(job: Transfer, keys: Set<string>) {
  const uses = new Map<string, Use[]>();
  if (!keys.size) return uses;
  job.source.forEach((source, list) => {
    if (!included(job, list)) return;
    source.tracks.forEach((track, position) => {
      const k = key(track);
      if (!keys.has(k)) return;
      let entries = uses.get(k);
      if (!entries) uses.set(k, (entries = []));
      let use = entries.at(-1);
      if (use?.list !== list)
        entries.push((use = { list, total: 0, positions: [] }));
      use.total++;
      if (use.positions.length < MAX_POSITIONS)
        use.positions.push(position + 1);
    });
  });
  return uses;
}
function usageView(job: Transfer, uses: Use[], i: number) {
  if (!uses.length) return "";
  const total = uses.reduce((n, u) => n + u.total, 0);
  const name = (u: Use) =>
    `<bdi>${esc(job.source[u.list].name)}</bdi>${started(job, u.list) ? " (transfer started)" : ""}`;
  if (total === 1) return `<small>In ${name(uses[0])}</small>`;
  const rows = uses.slice(0, MAX_LISTS).map((u) => {
    // Items dropped at import make the original playlist position unknowable.
    const where = job.source[u.list].skipped
      ? count(u.total, "entry", "entries")
      : (u.total === 1 ? "Track " : "Tracks ") +
        u.positions.join(", ") +
        (u.total > u.positions.length
          ? " and " + (u.total - u.positions.length) + " more"
          : "");
    return `<li>${name(u)}<small>${where}</small></li>`;
  });
  if (uses.length > MAX_LISTS)
    rows.push(
      `<li>And ${count(uses.length - MAX_LISTS, "more collection")}</li>`,
    );
  return `<details class="uses" data-details="uses-${i}"><summary>${count(total, "entry", "entries")} in ${count(uses.length, "collection")}</summary><p>One choice applies to every entry.</p><ul>${rows.join("")}</ul></details>`;
}

const listen = (c: Candidate, apple: boolean) =>
  apple
    ? `<a class="listen" href="https://music.apple.com/song/${encodeURIComponent(c.id)}" target="_blank" rel="noreferrer">Open in Apple Music ↗</a>`
    : `<a class="listen" href="https://www.youtube.com/watch?v=${encodeURIComponent(c.id)}" target="_blank" rel="noreferrer" aria-label="Open on YouTube: ${esc(c.title)} (new tab)">Open on YouTube <span aria-hidden="true">↗</span></a>`;

function card(
  options: ReviewOptions,
  i: number,
  match: Match | undefined,
  uses: Use[],
  open: boolean,
) {
  const { job, all, locked, demo, busy } = options;
  const apple = job.destination === "apple";
  const track = all[i],
    status = matchStatus(match),
    isLocked = locked.has(key(track)),
    many = (match?.choices.length || 0) > 1;
  const meta = [
    `<bdi>${esc(track.artist)}</bdi>`,
    track.album && `<bdi>${esc(track.album)}</bdi>`,
    track.durationMs && clock(track.durationMs),
  ]
    .filter(Boolean)
    .join(" · ");
  let body = "";
  if (!match) body = "<small>This track has not been searched yet.</small>";
  else if (!match.choices.length)
    body = "<small>No recordings found. This track will be left out.</small>";
  else {
    const choice = match.choices.find((c) => c.id === match.selected);
    const picks = match.choices
      .map(
        (c, n) =>
          `<option value="${esc(c.id)}" ${!match.undecided && match.selected === c.id ? "selected" : ""}>${many ? n + 1 + ". " : ""}${esc(c.title)} · ${esc(c.channel)}${c.durationMs ? " · " + clock(c.durationMs) : ""}</option>`,
      )
      .join("");
    body = `<select aria-label="${apple ? "Apple Music" : "YouTube"} match for ${esc(track.title)} by ${esc(track.artist)}" data-match="${i}" ${busy || isLocked ? "disabled" : ""}>${match.undecided ? '<option value="?" disabled selected>Choose a match or skip</option>' : ""}<option value="" ${status === "skipped" ? "selected" : ""}>Skip this track</option>${picks}</select>`;
    if (isLocked)
      body +=
        "<small>Locked because a collection with this track has started transferring.</small>";
    if (choice)
      body +=
        factLine(compare(track, choice)) + (demo ? "" : listen(choice, apple));
    if (many || !choice) {
      const rows = match.choices.map(
        (c) =>
          `<li><bdi class="recording">${esc(c.title)}</bdi>${c === choice ? ' <span class="picked">Selected</span>' : ""}<small><bdi>${esc(c.channel)}</bdi>${c.durationMs ? " · " + clock(c.durationMs) : ""}</small>${factLine(compare(track, c))}${demo ? "" : listen(c, apple)}</li>`,
      );
      const unknown =
        !track.durationMs && match.choices.some((c) => c.durationMs)
          ? "<p>Your import has no length for this track, so lengths cannot be compared.</p>"
          : "";
      body += `<details class="compare" data-details="compare-${i}" ${open ? "open" : ""}><summary>${many ? "Compare " + count(rows.length, "recording") : "Recording details"}</summary>${unknown}<ol${many ? "" : ' class="single"'}>${rows.join("")}</ol></details>`;
    }
  }
  return `<div class="match" data-status="${status}"><div class="match-head"><strong dir="auto">${esc(track.title)}</strong><span class="state">${labels[status]}</span></div><small>${meta}</small>${usageView(job, uses, i)}${body}</div>`;
}

export function renderReview(options: ReviewOptions): {
  html: string;
  page: number;
} {
  const { job, all, busy, query } = options;
  const known =
    options.filter === "missing" ||
    statuses.includes(options.filter as ReviewStatus);
  const filter = known ? options.filter : "";
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const totals = { review: 0, skipped: 0, none: 0, waiting: 0, matched: 0 };
  const indexes: number[] = [];
  all.forEach((track, i) => {
    const status = matchStatus(job.matches[key(track)]);
    totals[status]++;
    if (
      filter === "missing" ? status === "matched" : filter && filter !== status
    )
      return;
    if (terms.length) {
      const text = haystack(track);
      if (!terms.every((term) => text.includes(term))) return;
    }
    indexes.push(i);
  });
  const pages = Math.max(1, Math.ceil(indexes.length / PAGE_SIZE));
  const page = Math.max(0, Math.min(Math.trunc(options.page) || 0, pages - 1));
  const shown = indexes.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const uses = usage(job, new Set(shown.map((i) => key(all[i]))));
  // Open the next decision only. Opening every comparison would bury the list.
  const next = shown.find((i) => {
    const k = key(all[i]);
    return job.matches[k]?.undecided && !options.locked.has(k);
  });
  const option = (value: string, label: string, n: number) =>
    `<option value="${value}" ${filter === value ? "selected" : ""}>${label} (${n.toLocaleString("en")})</option>`;
  const empty = terms.length
    ? `No tracks found for “<bdi>${esc(query.trim())}</bdi>”${filter ? " with this status" : ""}. Try a different search${filter ? " or status" : ""}.`
    : filter === "missing"
      ? "All tracks have a match."
      : filter
        ? "No tracks have this status."
        : "No tracks to review.";
  const nav = (id: string, label: string) =>
    `<button class="link" data-act="${id}" ${busy ? "disabled" : ""}>${label}</button>`;
  const html = `<section class="review" aria-label="Track matches">
 <div class="review-tools"><input type="search" id="review-query" ${busy ? "disabled" : ""} value="${esc(query)}" placeholder="Search track, artist or album" aria-label="Search track, artist or album" aria-describedby="review-count" autocomplete="off" spellcheck="false">
 <select id="review-status" ${busy ? "disabled" : ""} aria-label="Match status">${option("", "All tracks", all.length)}${option("missing", "All unmatched", all.length - totals.matched)}${statuses.map((s) => option(s, labels[s], totals[s])).join("")}</select></div>
 <div class="review-line"><small id="review-count" aria-live="polite">${indexes.length === all.length ? count(all.length, "track") : indexes.length.toLocaleString("en") + " of " + count(all.length, "track")}</small>${filter || terms.length ? nav("reset-review", "Reset filters") : ""}</div>
 ${shown.length ? "" : `<p>${empty}</p>`}
 ${shown.map((i) => card(options, i, job.matches[key(all[i])], uses.get(key(all[i])) || [], i === next)).join("")}
 ${pages > 1 ? `<nav class="tools" aria-label="Match pages">${page ? nav("prev", "Previous") : ""}<small>Page ${page + 1} / ${pages}</small>${page + 1 < pages ? nav("next", "Next") : ""}</nav>` : ""}
 </section>`;
  return { html, page };
}
