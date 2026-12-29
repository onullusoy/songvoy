import {
  arrow,
  check,
  esc,
  heart,
  logo,
  plates,
  route,
  rows,
  sleeve,
  tiles,
} from "./art.ts";
import { importSpotify, type Collection, type Track } from "./archive.ts";
import {
  abandon,
  isSkipped,
  connect,
  included,
  started,
  reviewed,
  migrate,
  key,
  planned,
  resolveWrite,
  run,
  start,
  suggest,
  unique,
  type Transfer,
} from "./transfer.ts";
import { spotify, type SpotifyAccount } from "./spotify.ts";
import { authorizeSpotify } from "./spotify-auth.ts";
import {
  guidePosition,
  markTrack,
  musicSearch,
  revisitSkipped,
  undoMark,
  type Guide,
} from "./guide.ts";
import { report } from "./report.ts";
import { youtube, DetailsUnavailable } from "./youtube.ts";
import { restore, save } from "./storage.ts";

type State = {
  step: number;
  demo: boolean;
  chosen: number[];
  library?: Collection[]; // Legacy sessions only.
  spotify?: SpotifyAccount;
  job: Transfer;
  finished?: boolean;
  guide?: Guide;
};
const fresh = (): State => ({
  step: 1,
  demo: false,
  chosen: [],
  job: start([]),
});
let state = fresh(),
  busy = false,
  stop = false,
  warning = "",
  page = 0,
  filter = "",
  consent = false;
const app = document.querySelector<HTMLElement>("#app")!;
declare const GOOGLE_ENABLED: boolean;
declare const GUIDE_ONLY: boolean;
declare const AUTOMATIC_PREVIEW: boolean;
const ready = () =>
  GOOGLE_ENABLED &&
  !!globalThis.chrome?.runtime?.getManifest?.().oauth2?.client_id &&
  !!chrome.identity?.getAuthToken;
async function token(interactive = false) {
  if (!ready())
    throw Error("Google connection requires the configured Chrome extension.");
  try {
    const { token } = await chrome.identity.getAuthToken({ interactive });
    if (token) return token;
  } catch {
    /* Do not expose browser account details. */
  }
  throw Error(
    "Google access unavailable. Sign in to Chrome with your test account, then reconnect.",
  );
}
const invalidate = (token: string) =>
  chrome.identity.removeCachedAuthToken({ token });
declare const SPOTIFY_CLIENT_ID: string;
// Keep the OAuth and Web API adapters out of archive-only builds.
const source =
  SPOTIFY_CLIENT_ID &&
  typeof globalThis.chrome?.identity?.launchWebAuthFlow === "function"
    ? spotify((signal, prompt) =>
        authorizeSpotify(SPOTIFY_CLIENT_ID, signal, chrome.identity, prompt),
      )
    : undefined;
let controller = new AbortController();
let progress = "";
let spotifyActive = false;
function hasWrites() {
  const job = state.job;
  return !!(
    job.pending ||
    job.rejected ||
    Object.keys(job.targets).length ||
    Object.keys(job.cursors).length
  );
}
function download() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", report(state.job, state.guide)], {
      type: "text/csv;charset=utf-8",
    }),
  );
  a.download = "songvoy-report.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A single token binds the whole write session to the channel we verify.
async function destination() {
  if (GOOGLE_ENABLED) {
    const access = await token(true);
    return youtube(async () => access, invalidate);
  }
  throw Error("Google access is disabled in this build.");
}
const persist = () => save(state.step === 1 ? null : state);
app.insertAdjacentHTML("beforebegin", plates);
let layout: "gallery" | "list" = "gallery";
const icon = (i: number, liked: boolean, name = "") =>
  liked ? '<span class="heart">' + heart + "</span>" : sleeve(i, name);
const action = (id: string, label: string, disabled = false, detail = "") =>
  `<button class="primary" data-act="${id}" ${disabled || busy ? "disabled" : ""}>${label}<span>${detail}${arrow}</span></button>`;
const link = (id: string, label: string) =>
  '<button class="link" data-act="' +
  id +
  '" ' +
  (busy ? "disabled" : "") +
  ">" +
  label +
  "</button>";
const ticket = (body: string) => '<div class="ticket">' + body + "</div>";
function preview(): Collection[] {
  const albums = [
    ["Pacific Drive", "Pearl Current", "Sundown", "Over the Bay", "Old Pier"],
    ["Sunday Vinyl", "Cedar Street", "Side A", "Cotton Blue", "Second Hand"],
    [
      "Midnight Jazz",
      "July & May",
      "After Hours",
      "In the Booth",
      "Last Train",
    ],
    [
      "Slow Mornings",
      "Tiny Cabin",
      "First Light",
      "Sunday Paper",
      "Quiet Hours",
    ],
    ["Liked Songs", "New Harbor", "Fast Lane", "Neighbors", "Home Again"],
  ];
  return albums.map(([name, artist, ...titles]) => ({
    name,
    liked: name === "Liked Songs",
    skipped: 0,
    tracks: titles.map((title) => ({ artist, title, album: name })),
  }));
}
function importView() {
  const mode = AUTOMATIC_PREVIEW
    ? "<strong>Automatic beta</strong> · Only approved Google test accounts can connect. Review matches before SongVoy creates private playlists."
    : ready()
      ? "Review matches before SongVoy creates private playlists on your YouTube channel."
      : "<strong>Manual guide</strong> · Search YouTube Music one track at a time. You add each song and SongVoy saves your place.";
  return `<div class="intro"><div class="records" aria-hidden="true">${sleeve(2)}${sleeve(1)}${sleeve(0)}</div>
  <h1>Move your playlists</h1>${route}</div>
  ${source ? "<p>Read your profile and your own playlists. Liked Songs are read only if you select them. Your Spotify library stays unchanged.</p>" + action("spotify", "Connect Spotify") : ""}
  <label class="drop" id="drop"><input id="files" type="file" accept=".zip,.json" multiple ${busy ? "disabled" : ""}>
  <span class="primary">Import files${arrow}</span><small>Choose or drop your Spotify ZIP or JSON files</small></label>
  <p>${mode}</p>
  <details><summary>How do I get my files?</summary><p>Request <strong>Account data</strong> in <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">Spotify privacy settings ↗</a>. Import the ZIP as it arrives, or choose your playlist and library JSON files. No Premium needed.</p></details>
  ${ticket('<div class="tools">' + link("demo", "Try sample") + "<small>No sign-in needed</small></div>")}`;
}
function quantity(n: number, noun: string, plural = noun + "s") {
  return n + " " + (n === 1 ? noun : plural);
}
function allChosen(selected = new Set(state.chosen)) {
  return state.job.source.every((l, i) => l.liked || selected.has(i));
}
function chooseView() {
  const { job, chosen } = state,
    selected = new Set(chosen),
    picks = job.source.filter((_, i) => selected.has(i));
  const automatic = ready() || (state.demo && !GUIDE_ONLY);
  const size = (l: Collection) =>
    l.loaded === false ? l.size : l.tracks.length;
  const count = picks.reduce((n, l) => n + (size(l) || 0), 0);
  const skipped = picks.reduce((n, l) => n + l.skipped, 0);
  const available = job.source.some((l, i) => !l.liked && !started(job, i));
  const mode = (id: typeof layout, label: string, glyph: string) =>
    `<button data-act="${id}" aria-label="${label}" aria-pressed="${layout === id}" ${busy ? "disabled" : ""}>${glyph}</button>`;
  const items = job.source.map((l, i) => {
    const locked = started(job, i);
    const n = size(l);
    return `<label class="row ${l.liked ? "liked" : "playlist"}">
      <input type="checkbox" data-list="${i}" ${selected.has(i) ? "checked" : ""} ${busy || locked ? "disabled" : ""}>
      ${icon(i, l.liked, l.name)}
      <span class="caption"><b dir="auto">${esc(l.name)}</b><small>${locked ? "Locked" : n === undefined ? "Opt in" : quantity(n, "track")}${l.liked ? " · Optional" : ""}</small></span>
      <span class="tick" aria-hidden="true">${l.liked ? "" : check}</span></label>`;
  });
  const playlists = items.filter((_, i) => !job.source[i].liked);
  const likes = items.filter((_, i) => job.source[i].liked);
  const total =
    quantity(count, "track") +
    (picks.some((l) => l.liked && size(l) === undefined) ? " + likes" : "");
  return `<h1>Your playlists</h1>${route}
  ${state.spotify ? "<p>Spotify · <strong>" + esc(state.spotify.name) + "</strong></p>" : ""}
  <div class="tools selection">${available ? link("all", allChosen(selected) ? "Clear playlists" : "Select all") : ""}<small aria-live="polite">${picks.length} selected</small>
  ${playlists.length ? '<div class="modes">' + mode("gallery", "Gallery view", tiles) + mode("list", "List view", rows) + "</div>" : ""}</div>
  ${playlists.length ? `<div class="lists ${layout}">${playlists.join("")}</div>` : ""}
  ${likes.join("")}
  ${skipped ? "<p>" + skipped + " items skipped at import.</p>" : ""}
  ${ticket(action("review", automatic ? (AUTOMATIC_PREVIEW && !state.demo ? "Automatic transfer" : "Review matches") : "Start guide", !picks.length, total) + (automatic && !state.demo && !hasWrites() && count ? link("guide", "Manual guide") : ""))}`;
}
function selectedLists() {
  return state.job.source.filter((_, i) => included(state.job, i));
}
function tracks() {
  return unique(selectedLists());
}
function lockedKeys() {
  return new Set(
    state.job.source.flatMap((l, i) =>
      started(state.job, i) ? l.tracks.map(key) : [],
    ),
  );
}
function choices(t: Track, i: number, locked: boolean) {
  const m = state.job.matches[key(t)];
  return `<div class="match"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}</small>
 ${
   m
     ? `<select aria-label="YouTube match for ${esc(t.title)}" data-match="${i}" ${busy || locked || !m.choices.length ? "disabled" : ""}>${m.undecided ? '<option value="?" disabled selected>Choose a match or skip</option>' : ""}<option value="">${m.choices.length ? "Skip this track" : "No matches"}</option>${m.choices.map((c) => `<option value="${esc(c.id)}" ${m.selected === c.id ? "selected" : ""}>${esc(c.title)} · ${esc(c.channel)}</option>`).join("")}</select>
 ${m.selected && !state.demo ? '<a class="listen" href="https://www.youtube.com/watch?v=' + encodeURIComponent(m.selected) + '" target="_blank" rel="noreferrer">Open on YouTube ↗</a>' : ""}`
     : "<small>Waiting for search</small>"
 }</div>`;
}
function summary() {
  const { job } = state;
  let waiting = 0,
    unmatched = 0,
    skipped = 0,
    undecided = 0,
    done = 0,
    readyLists = 0,
    likes = 0,
    remaining = 0,
    creates = 0,
    verify = 0;
  const reasons = new Map<string, number>();
  job.source.forEach((list, i) => {
    if (!included(job, i)) return;
    skipped += list.skipped;
    for (const [reason, count] of Object.entries(list.reasons || {}))
      reasons.set(reason, (reasons.get(reason) || 0) + count);
    for (const track of list.tracks) {
      const match = job.matches[key(track)];
      if (!match) waiting++;
      else if (match.undecided) undecided++;
      else if (!match.choices.length) unmatched++;
      else if (!match.selected) skipped++;
    }
    const cursor = job.cursors[i] || 0;
    done += cursor;
    if (!reviewed(job, list)) return;
    const n = planned(job, list).length - cursor;
    if (n > 0) {
      readyLists++;
      remaining += n;
      if (list.liked) likes += n;
      else if (!job.targets[i]) creates++;
    } else if (
      job.targets[i] &&
      !job.verified?.[i] &&
      !job.abandoned?.includes(i)
    )
      verify++;
  });
  const missed = job.skipped?.reduce((n, s) => n + s.count, 0) || 0;
  const details = [...reasons]
    .filter(([, n]) => n)
    .map(([k, n]) => n + " " + k)
    .join(", ");
  const skippedCount = skipped + missed;
  const statuses = [
    waiting && waiting + " waiting",
    undecided && undecided + " to review",
    unmatched && unmatched + " unmatched",
    skippedCount && skippedCount + " skipped",
    job.rejected && "1 rejected",
    done > missed && done - missed + " completed",
  ].filter(Boolean);
  const counts = statuses.length
    ? `<p class="counts">${statuses.join(" · ")}${details ? "<br>Import skips: " + esc(details) : ""}</p>`
    : "";
  return {
    counts,
    readyLists,
    likes,
    remaining,
    creates,
    verify,
    waiting,
    undecided,
    missed,
  };
}
function finishedBatch() {
  const { remaining, waiting, undecided, verify } = summary();
  return !(remaining || waiting || undecided || verify);
}
function guideView(guide: Guide) {
  const lists = selectedLists();
  const { added, skipped, total, current } = guidePosition(lists, guide);
  const undo = guide.history.length ? link("undo-mark", "Undo last") : "";
  const tools =
    '<div class="tools">' + undo + link("report", "Download CSV") + "</div>";
  const counts = `<div class="tools"><small>${added} marked done · ${skipped} skipped</small><small>${total - added - skipped} left</small></div>`;
  if (!current)
    return `<h1>Guide complete.</h1>${route}${counts}
      <p>${state.demo ? "Sample complete. No changes were made." : "These are your own marks. Check your playlists and likes in YouTube Music. SongVoy cannot verify changes in another tab."}</p>
      ${ticket((skipped ? action("revisit", "Review skipped") : "") + tools)}`;
  const { list, i, offset } = current;
  const song = list.tracks[offset];
  const instruction = list.liked
    ? "Like the recording you want in YouTube Music, then return here."
    : "Add the recording to this playlist in YouTube Music, then return here. Choose Private if you create it.";
  return `<h1>Manual guide</h1>${counts}
    <div class="row">${icon(state.job.source.indexOf(list), list.liked, list.name)}<span>${esc(list.name)}<small>Collection ${i + 1} of ${lists.length}</small></span><small>${offset + 1} / ${list.tracks.length}</small></div>
    <div class="match guide-song" aria-live="polite"><strong>${esc(song.title)}</strong><small>${esc(song.artist)}${song.album ? " · " + esc(song.album) : ""}</small></div>
    ${
      state.demo
        ? "<p>Sample only. In a real import, Search music opens YouTube Music in a new tab. Practice marking this song or skipping it.</p>" +
          action("guide-done", "Mark done")
        : `<p>${instruction} Only the artist and title go into the search.</p>
      <a class="primary" href="${esc(musicSearch(song))}" target="_blank" rel="noreferrer">Search music<span aria-hidden="true">↗</span></a>`
    }
    <div class="tools">${link("guide-skip", "Skip")}${state.demo ? "" : link("guide-done", "Mark done")}</div>
    ${ticket(tools)}`;
}
function reviewView() {
  const { job, demo } = state,
    all = tracks(),
    locked = lockedKeys(),
    stats = summary();
  const searched = all.filter((t) => job.matches[key(t)]).length;
  const picked = all.filter((t) => job.matches[key(t)]?.selected).length;
  const uncertain = all.filter(
    (t) => job.matches[key(t)]?.undecided && !locked.has(key(t)),
  ).length;
  const indexes = all
    .map((_, i) => i)
    .filter((i) => !filter || !job.matches[key(all[i])]?.selected);
  page = Math.max(0, Math.min(page, Math.ceil(indexes.length / 10) - 1));
  const authorized = !!job.account || demo;
  const canProceed = !!(stats.readyLists || stats.verify);
  const workload = selectedLists().reduce(
    (n, l) => n + l.tracks.length + Number(!l.liked),
    0,
  );
  return `<h1>Review matches</h1>${route}
 ${
   demo
     ? "<p>Sample matches only. No account changes.</p>"
     : `<p>${job.account ? "YouTube channel · <strong>" + esc(job.account.name) + "</strong>" : "Connect your YouTube channel to search for matches."} Search sends song titles and artists to YouTube. No changes until you confirm. By using YouTube you agree to its <a href="https://www.youtube.com/t/terms" rel="noreferrer" target="_blank">Terms of Service</a>.</p>
 <details><summary>${quantity(all.length - searched, "search", "searches")} left · up to ${50 * workload} write units</summary><p>Shared daily limits: 100 searches and 10,000 general units. ${all.length > searched ? "Allow at least " + quantity(Math.ceil((all.length - searched) / 100), "daily search allocation") + "." : ""} Each playlist, entry or like costs 50 units. Reads cost extra.</p></details>
 ${!ready() ? '<p class="notice">Live search needs the configured Chrome extension. You can still inspect your export or try a sample.</p>' : ""}
 ${job.account ? '<div class="tools">' + link("connect", "Reconnect") + (hasWrites() ? "" : link("switch", "Switch account")) + "</div>" : action("connect", "Connect Google", !ready())}`
 }
 ${
   authorized
     ? `<div class="tools"><small>${searched} / ${all.length} searched</small>${searched < all.length && !busy ? (canProceed ? link : action)("search", searched ? "Resume search" : "Match all") : ""}</div>
 ${stats.counts}
 ${uncertain && !busy ? `<div class="notice"><p>Choose recordings for ${quantity(uncertain, "uncertain match", "uncertain matches")} or skip them together. You can change these choices before transfer.</p>${link("skip-uncertain", "Skip uncertain")}</div>` : ""}
 ${canProceed ? action("confirm", "Review transfer") : searched === all.length && !uncertain && !busy ? '<p class="notice">No tracks are ready to transfer. Choose a recording below or go back to your playlists.</p>' : ""}
 <div class="tools"><small>${picked} matched · ${quantity(stats.readyLists, "collection")} ready</small>${link("report", "Download CSV")}</div>
 <label class="check"><input type="checkbox" id="filter" ${filter ? "checked" : ""}>Unmatched only</label>
 ${!indexes.length && filter ? "<p>All tracks have a match.</p>" : ""}
 ${indexes
   .slice(page * 10, page * 10 + 10)
   .map((i) => choices(all[i], i, locked.has(key(all[i]))))
   .join("")}
 <div class="tools">${page ? link("prev", "Previous") : ""}${indexes.length > 10 ? "<small>Page " + (page + 1) + " / " + Math.ceil(indexes.length / 10) + "</small>" : ""}${indexes.length > (page + 1) * 10 ? link("next", "Next") : ""}</div>`
     : ""
 }
 `;
}
function recovery(job: Transfer) {
  const issue = job.pending || job.rejected!;
  const list = job.source[issue.list];
  const video = planned(job, list)[issue.index];
  const track = list.tracks.find(
    (t) => job.matches[key(t)]?.selected === video,
  );
  const what = issue.create
    ? "Create playlist"
    : (list.liked ? "Like" : "Add") + " “" + (track?.title || "track") + "”";
  return `<p><strong>${esc(list.name)}</strong> · ${esc(what)}</p>
 ${
   job.pending
     ? `<p>Check <a href="https://www.youtube.com/feed/playlists" target="_blank" rel="noreferrer">YouTube ↗</a> first. Retrying a completed action could create a duplicate.</p>
 ${issue.create ? '<input id="existing" placeholder="Existing YouTube playlist URL" aria-label="Existing YouTube playlist URL">' : ""}
 ${link("applied", "Already added")}`
     : "<p>YouTube declined this change.</p>"
 }
 <div class="tools">${link("retry", "Allow retry")}${link("skip", issue.create ? "Skip playlist" : "Skip track")}</div>`;
}
function transferView() {
  const { job, demo, finished } = state;
  const stats = summary();
  const collectionRows = job.source
    .map((l, i) => {
      if (!included(job, i)) return "";
      const target = job.targets[i],
        name = esc(l.name),
        n = planned(job, l).length;
      const status = job.abandoned?.includes(i)
        ? "Unverified"
        : !reviewed(job, l)
          ? "Waiting"
          : job.verified?.[i]
            ? "Verified"
            : !n
              ? "Skipped"
              : !busy && !started(job, i)
                ? quantity(n, l.liked ? "like" : "track")
                : (job.cursors[i] || 0) + " / " + n;
      return `<div class="row">${icon(i, l.liked, l.name)}<span>${target ? '<a target="_blank" rel="noreferrer" href="https://www.youtube.com/playlist?list=' + encodeURIComponent(target) + '">' + name + " ↗</a>" : name}</span><small>${status}</small></div>`;
    })
    .join("");
  const locked = !!(job.pending || job.rejected);
  const sentLikes = job.source.reduce(
    (sum, list, i) =>
      sum +
      (list.liked
        ? (job.cursors[i] || 0) -
          (job.skipped
            ?.filter((s) => s.list === i)
            .reduce((n, s) => n + s.count, 0) || 0)
        : 0),
    0,
  );
  const next =
    !stats.remaining && !stats.verify && (stats.waiting || stats.undecided);
  return `<h1>${finished ? (demo ? "Sample complete." : stats.missed || job.abandoned?.length ? "Finished with skips." : "Transfer complete.") : busy ? "Transferring…" : next ? "Batch complete." : "Review transfer"}</h1>
 ${route}<p>${demo ? "Sample only. Nothing will be sent." : "YouTube channel · <strong>" + esc(job.account!.name) + "</strong>. Playlists are private. Only music recognized by YouTube will appear in YouTube Music."}</p>
 <div class="lists">${collectionRows}</div>${stats.counts}
 ${job.conflict !== undefined ? '<p class="notice">Could not verify “' + esc(job.source[job.conflict].name) + "”. Verify again or stop writing to this playlist and leave it as it is.</p>" + link("abandon", "Skip playlist") : ""}
 ${ticket(`<div class="tools"><span>${finished ? (demo ? "Simulation · " : Object.keys(job.targets).length + " created · ") + quantity(sentLikes, "like") : quantity(stats.creates, "new playlist") + " · " + quantity(stats.likes, "like")}</span>${link("report", "Download CSV")}</div>
 ${
   finished
     ? action("clear", "Start over")
     : locked && !busy
       ? recovery(job)
       : next
         ? action("more", "Continue review")
         : `<label class="check"><input type="checkbox" id="confirm" ${consent ? "checked" : ""} ${busy ? "disabled" : ""}>I approve ${quantity(stats.creates, "new private playlist")}, ${quantity(stats.remaining - stats.likes, "playlist entry", "playlist entries")} and ${quantity(stats.likes, "YouTube like")}${demo ? " in this simulation" : ""}.</label>
 ${action("transfer", demo ? "Simulate transfer" : !stats.remaining ? "Verify results" : hasWrites() ? "Resume transfer" : "Start transfer", !consent)}`
 }`)}`;
}
function draw() {
  const old = document.querySelector(".lists")?.scrollTop || 0;
  const active = document.activeElement as HTMLElement | null;
  const focus = active?.id
    ? "#" + active.id
    : active?.dataset.list
      ? '[data-list="' + active.dataset.list + '"]'
      : active?.dataset.match
        ? '[data-match="' + active.dataset.match + '"]'
        : undefined;
  const back =
    state.step > 1 &&
    state.job.conflict === undefined &&
    !state.job.pending &&
    !state.job.rejected &&
    !state.finished &&
    !state.guide?.history.length &&
    !(state.step === 2 && hasWrites());
  const main = state.guide
    ? guideView(state.guide)
    : [importView, chooseView, reviewView, transferView][state.step - 1]();
  const changed =
    app.querySelector("article")?.dataset.step !== String(state.step);
  app.innerHTML = `<article data-step="${state.step}"><header>${logo}<small>${state.demo ? "Sample · " : ""}<strong>0${state.step}</strong> / 04</small></header>
 ${warning ? '<p role="alert">' + esc(warning) + "</p>" : ""}
 ${state.job.quota && !state.guide && !warning ? '<p class="notice">' + esc(state.job.quota) + "</p>" : ""}
 ${busy ? '<div class="tools" role="status">' + esc(progress || "Working…") + '  <button class="link" data-act="pause">Pause</button></div>' : ""}
 ${main}</article>
 <footer>${back ? link("back", "← Back") : "<span>Runs on this device</span>"}${state.step > 1 ? (state.spotify && spotifyActive ? link("disconnect", "Disconnect Spotify") : "") + link("reset", "Clear data") : ""}<a href="privacy.html" target="_blank" rel="noreferrer">Privacy</a></footer>`;
  const list = document.querySelector(".lists");
  if (changed) {
    window.scrollTo(0, 0);
    const title = app.querySelector("h1");
    if (title && state.step > 1) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  } else if (list) list.scrollTop = old;
  if (focus && !busy && !changed)
    document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
async function task(fn: () => Promise<void>) {
  if (busy) return;
  busy = true;
  stop = false;
  controller = new AbortController();
  progress = "";
  warning = "";
  draw();
  try {
    await fn();
    await persist();
  } catch (e) {
    if (state.step === 1) source?.disconnect();
    warning =
      e instanceof DOMException && e.name === "AbortError"
        ? "Paused. Resume when ready."
        : e instanceof Error
          ? e.message
          : "Something went wrong.";
    if (/limit reached|quota|rate limit/i.test(warning)) {
      state.job.quota = warning;
      await persist().catch(() => {
        warning = "Unable to save progress.";
      });
    }
  } finally {
    busy = false;
    draw();
  }
}
function useSource(source: Collection[], demo: boolean) {
  state = {
    step: 2,
    job: start(source),
    chosen: source.flatMap((l, i) => (l.liked ? [] : [i])),
    demo,
  };
  page = 0;
  filter = "";
  consent = false;
}
const loadFiles = (files: File[]) =>
  task(async () => useSource(await importSpotify(files), false));

app.onchange = async (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "files" && el.files?.length) return loadFiles([...el.files]);
  if (el.id === "confirm") {
    consent = el.checked;
    draw();
    return;
  }
  if (el.id === "filter") {
    filter = el.checked ? "missing" : "";
    page = 0;
    draw();
    return;
  }
  if (el.dataset.list !== undefined) {
    const i = +el.dataset.list;
    state.chosen = el.checked
      ? [...state.chosen, i]
      : state.chosen.filter((n) => n !== i);
  }
  if (el.dataset.match !== undefined) {
    const k = key(tracks()[+el.dataset.match]);
    if (lockedKeys().has(k)) return;
    const match = state.job.matches[k];
    match.selected = el.value;
    match.undecided = false;
  }
  draw();
  await persist().catch(() => {
    warning = "Unable to save progress.";
    draw();
  });
};
app.ondragover = (e) => e.preventDefault();
app.ondrop = (e) => {
  e.preventDefault();
  if (state.step === 1 && e.dataTransfer)
    void loadFiles([...e.dataTransfer.files]);
};
app.onclick = (e) => {
  const id = (e.target as Element).closest("button")?.dataset.act;
  if (!id) return;
  if (id === "gallery" || id === "list") {
    layout = id;
    const container = app.querySelector(".lists");
    if (container) container.className = "lists " + layout;
    app
      .querySelectorAll<HTMLElement>(".modes button")
      .forEach((button) =>
        button.setAttribute("aria-pressed", String(button.dataset.act === id)),
      );
    return;
  }
  if (id === "pause") {
    stop = true;
    controller.abort();
    return;
  }
  if (id === "report") return download();
  const existing =
    document.querySelector<HTMLInputElement>("#existing")?.value || "";
  if (
    (id === "reset" ||
      (id === "back" &&
        state.step === 2 &&
        Object.keys(state.job.matches).length > 0)) &&
    !confirm(
      "Clear saved progress and matches? Online changes stay in place. Starting again may create duplicate playlists.",
    )
  )
    return;
  void task(async () => {
    const job = state.job;
    switch (id) {
      case "disconnect":
        source?.disconnect();
        spotifyActive = false;
        warning =
          "Spotify disconnected. Your local job is saved. Clear data to remove it.";
        break;
      case "abandon":
        abandon(job);
        state.finished = finishedBatch();
        consent = false;
        break;
      case "clear":
      case "reset":
        source?.disconnect();
        spotifyActive = false;
        if (GOOGLE_ENABLED && !state.demo && ready())
          await chrome.identity.clearAllCachedAuthTokens().catch(() => {});
        state = fresh();
        page = 0;
        filter = "";
        consent = false;
        break;
      case "spotify": {
        if (!source) return;
        const { account, lists } = await source.library(controller.signal);
        useSource(lists, false);
        state.spotify = account;
        spotifyActive = true;
        break;
      }
      case "demo":
        useSource(preview(), true);
        state.chosen = [0, 1, 2];
        break;
      case "all": {
        const clear = allChosen();
        state.chosen = job.source.flatMap((l, i) =>
          started(job, i) || (l.liked ? state.chosen.includes(i) : !clear)
            ? [i]
            : [],
        );
        break;
      }
      case "guide-done":
      case "guide-skip":
      case "undo-mark":
      case "revisit": {
        const guide = state.guide;
        if (!guide) return;
        const lists = selectedLists();
        if (id === "undo-mark") undoMark(guide);
        else if (id === "revisit") revisitSkipped(guide);
        else markTrack(lists, guide, id === "guide-done" ? "added" : "skipped");
        state.step = guidePosition(lists, guide).current ? 3 : 4;
        break;
      }
      case "guide":
      case "review": {
        if (state.spotify) {
          const selected = job.source.flatMap((l, i) =>
            state.chosen.includes(i) && !l.loaded ? [i] : [],
          );
          for (const [j, i] of selected.entries()) {
            if (stop) return;
            if (!source)
              throw Error(
                "Only previously loaded playlists are available. Deselect unread lists or import your Spotify files in a new job.",
              );
            progress = "Reading " + (j + 1) + " / " + selected.length;
            draw();
            job.source[i] = await source.load(
              state.spotify,
              job.source[i],
              controller.signal,
            );
            spotifyActive = true;
            await persist();
          }
          if (stop) return;
          if (job.quota?.startsWith("Spotify")) delete job.quota;
        }
        job.excluded = job.source.flatMap((_, i) =>
          state.chosen.includes(i) ? [] : [i],
        );
        if (!tracks().length)
          throw Error("No playable songs selected. Choose another playlist.");
        if (
          (GUIDE_ONLY || !state.demo) &&
          !hasWrites() &&
          (id === "guide" || !ready())
        ) {
          state.guide = { marks: [], history: [] };
        }
        if (state.demo && !state.guide)
          for (const t of tracks())
            job.matches[key(t)] ??= suggest(t, [
              { id: key(t), title: t.title, channel: t.artist },
            ]);
        state.step = 3;
        page = 0;
        filter = "";
        break;
      }
      case "back":
        if (state.guide?.history.length) return;
        delete state.guide;
        if (state.step === 2) {
          source?.disconnect();
          state = fresh();
          filter = "";
          page = 0;
        } else if (state.step === 3) {
          if (state.library && !hasWrites()) {
            job.source = state.library;
            delete state.library;
          }
          state.step = 2;
        } else state.step = 3;
        consent = false;
        break;
      case "connect":
        await connect(job, await destination());
        break;
      case "switch":
        if (hasWrites()) return;
        if (GOOGLE_ENABLED) await chrome.identity.clearAllCachedAuthTokens();
        delete job.account;
        consent = false;
        break;
      case "search": {
        const api = await destination();
        await connect(job, api);
        delete job.quota;
        const remaining = tracks().filter((t) => !job.matches[key(t)]);
        for (const [i, t] of remaining.entries()) {
          if (stop) break;
          progress = "Matching " + (i + 1) + " of " + remaining.length;
          draw();
          try {
            job.matches[key(t)] = suggest(t, await api.search(t));
          } catch (error) {
            if (error instanceof DetailsUnavailable) {
              job.matches[key(t)] = {
                choices: error.choices,
                selected: "",
                undecided: true,
              };
              await persist();
            }
            throw error;
          }
          await persist();
        }
        break;
      }
      case "skip-uncertain": {
        const locked = lockedKeys();
        for (const track of tracks()) {
          const k = key(track);
          const match = job.matches[k];
          if (match?.undecided && !locked.has(k)) {
            match.selected = "";
            match.undecided = false;
          }
        }
        break;
      }
      case "prev":
        page--;
        break;
      case "next":
        page++;
        break;
      case "more":
        state.step = 3;
        filter = "missing";
        page = 0;
        consent = false;
        break;
      case "confirm":
        state.step = 4;
        consent = false;
        break;
      case "retry":
      case "skip":
      case "applied": {
        let playlistId: string | undefined;
        if (id === "applied" && job.pending?.create) {
          const url = new URL(existing);
          if (
            !["www.youtube.com", "music.youtube.com", "youtube.com"].includes(
              url.hostname,
            )
          )
            throw Error("Use a YouTube playlist link.");
          playlistId = url.searchParams.get("list") || "";
          if (!playlistId || Object.values(job.targets).includes(playlistId))
            throw Error("Choose a different playlist.");
          const dest = await destination();
          await connect(job, dest);
          await dest.verify!(
            playlistId,
            job.account!.id,
            job.source[job.pending.list].name,
            [],
          );
        } else if (
          job.pending &&
          !job.pending.create &&
          !job.source[job.pending.list].liked
        ) {
          const { list, index } = job.pending;
          const dest = await destination();
          await connect(job, dest);
          const expected = planned(job, job.source[list])
            .slice(0, index + Number(id === "applied"))
            .filter((_, j) => !isSkipped(job, list, j));
          await dest.verify!(
            job.targets[list],
            job.account!.id,
            job.source[list].name,
            expected,
          );
        }
        resolveWrite(job, id, playlistId);
        state.finished = finishedBatch();
        consent = false;
        break;
      }
      case "transfer":
        if (!consent || job.pending || job.rejected) return;
        consent = false;
        if (state.demo)
          job.source.forEach((l, i) => {
            if (included(job, i)) job.cursors[i] = planned(job, l).length;
          });
        else {
          const dest = await destination();
          await run(
            job,
            dest,
            async () => {
              await persist();
              draw();
            },
            () => stop,
          );
        }
        if (!stop && !summary().waiting) delete job.quota;
        state.finished = finishedBatch();
        break;
    }
  });
};
// A page restored from the back/forward cache no longer holds the session lock.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
// Keep the shared lock compatible with tabs opened before the rename.
navigator.locks.request(
  "tuneferry-session",
  { ifAvailable: true },
  async (lock) => {
    if (!lock) {
      app.innerText =
        "SongVoy is already open. Close the other tab and reload.";
      return;
    }
    try {
      state = (await restore()) || fresh();
      migrate(state.job);
      if (state.library) migrate({ ...state.job, source: state.library });
      if (state.library && hasWrites()) {
        state.chosen = state.job.source.map((_, i) => i);
        delete state.library;
      }
      draw();
    } catch {
      app.innerText = "Local storage unavailable. Allow storage and reload.";
      return;
    }
    await new Promise<void>((resolve) =>
      window.addEventListener("pagehide", () => resolve(), { once: true }),
    );
  },
);
