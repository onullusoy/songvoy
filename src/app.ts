import { importSpotify, type Collection, type Track } from "./archive.ts";
import {
  connect,
  key,
  planned,
  resolveWrite,
  run,
  start,
  suggest,
  unique,
  type Transfer,
} from "./transfer.ts";
import { youtube } from "./youtube.ts";
import { restore, save } from "./storage.ts";

type State = {
  step: number;
  demo: boolean;
  chosen: number[];
  library?: Collection[];
  job: Transfer;
  finished?: boolean;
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
const esc = (x: string) =>
  x
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const ready = () =>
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
const api = youtube(token, invalidate);
// A single token binds the whole write session to the channel we verify.
async function destination() {
  const access = await token(true);
  return youtube(async () => access, invalidate);
}
const persist = () => save(state);
const logo =
  '<svg viewBox="0 0 32 32" width="36" height="36" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"><path d="M3 19V7l7 8 6-10 6 10 7-8v12M3 23q4-4 9 0t9 0 8 0M5 28q4-3 8 0t8 0 6 0"/></svg>';
const icon = (i: number, liked: boolean) =>
  '<span class="cover c' +
  (liked ? 3 : i % 3) +
  '">' +
  (liked ? "♥" : "") +
  "</span>";
const action = (id: string, label: string, disabled = false) =>
  '<button class="primary" data-act="' +
  id +
  '" ' +
  (disabled || busy ? "disabled" : "") +
  ">" +
  label +
  '<span aria-hidden="true">→</span></button>';
const link = (id: string, label: string) =>
  '<button class="link" data-act="' +
  id +
  '" ' +
  (busy ? "disabled" : "") +
  ">" +
  label +
  "</button>";
const route =
  '<div class="route"><span><i></i>Spotify</span><b></b>→<span><i></i>YouTube Music</span></div>';
const ticket = (body: string) => '<div class="ticket">' + body + "</div>";
function preview(): Collection[] {
  return [
    "Late Ferry Home",
    "Kitchen Radio",
    "Rainy Platform",
    "Liked Songs",
  ].map((name, i) => ({
    name,
    liked: i === 3,
    skipped: 0,
    tracks: ["Sundown", "Over the Bay", "Old Pier"].map((title, j) => ({
      artist: ["Pearl Current", "Cedar Street", "July & May", "Tiny Cabin"][i],
      title,
      album: "Volume " + (j + 1),
    })),
  }));
}
function importView() {
  return `<h1>Switch platforms.<br>Keep your music.</h1>${route}
  <label class="drop" id="drop"><input id="files" type="file" accept=".zip,.json" multiple ${busy ? "disabled" : ""}>
  <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 14V9h15l5 5h18v25H5z"/><path d="M24 33V20m-6 6 6-6 6 6"/></svg>
  <strong>Choose Spotify files</strong><small>Drop an account ZIP or playlist and library JSON files here</small></label>
  <p>Get your <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">Spotify account data ↗</a>. Your archive stays on this device.</p>
  ${ticket(link("demo", "Try a sample") + "<small>No sign-in needed</small>")}`;
}
function chooseView() {
  const { job, chosen } = state,
    picks = job.source.filter((_, i) => chosen.includes(i));
  const count = picks.reduce((n, l) => n + l.tracks.length, 0);
  const skipped = picks.reduce((n, l) => n + l.skipped, 0);
  return `<h1>What’s coming<br>with you?</h1>${route}
 <div class="tools">${link("all", chosen.length === job.source.length ? "Clear selection" : "Select all")}<small>${job.source.length} collections</small></div>
 <div class="lists">${job.source.map((l, i) => `<label class="row"><input type="checkbox" data-list="${i}" ${chosen.includes(i) ? "checked" : ""} ${busy ? "disabled" : ""}>${icon(i, l.liked)}<span>${esc(l.name)}</span><small>${l.tracks.length}</small></label>`).join("")}</div>
 ${skipped ? "<p>" + skipped + " unsupported items skipped.</p>" : ""}
 ${ticket('<div class="tools"><span>' + picks.length + " selected</span><span>" + count + " tracks</span></div>" + action("review", "Review matches", !count))}`;
}
function tracks() {
  return unique(state.job.source);
}
function choices(t: Track, i: number) {
  const m = state.job.matches[key(t)];
  return `<div class="match"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}</small>
 ${
   m
     ? `<select aria-label="YouTube match for ${esc(t.title)}" data-match="${i}" ${busy ? "disabled" : ""}><option value="">${m.choices.length ? "Skip this track" : "No matches"}</option>${m.choices.map((c) => `<option value="${esc(c.id)}" ${m.selected === c.id ? "selected" : ""}>${esc(c.title)} · ${esc(c.channel)}</option>`).join("")}</select>
 ${m.selected && !state.demo ? '<a class="listen" href="https://www.youtube.com/watch?v=' + encodeURIComponent(m.selected) + '" target="_blank" rel="noreferrer">Open on YouTube ↗</a>' : ""}`
     : "<small>Waiting for search</small>"
 }</div>`;
}
function reviewView() {
  const { job, demo } = state,
    all = tracks(),
    searched = all.filter((t) => job.matches[key(t)]).length;
  const picked = all.filter((t) => job.matches[key(t)]?.selected).length;
  const indexes = all
    .map((_, i) => i)
    .filter((i) => !filter || !job.matches[key(all[i])]?.selected);
  page = Math.max(0, Math.min(page, Math.ceil(indexes.length / 10) - 1));
  const authorized = !!job.account || demo;
  return `<h1>Check your<br>matches.</h1>${route}
 ${
   demo
     ? "<p>Sample matches only. No account changes.</p>"
     : `<p>${job.account ? "YouTube channel · <strong>" + esc(job.account.name) + "</strong>" : "Connect your YouTube channel to search for matches."} Searches send only song titles and artists to YouTube. Nothing is added until you confirm.</p>
 ${!ready() ? '<p class="notice">Live search needs the configured Chrome extension. You can still inspect your export or try a sample.</p>' : ""}
 ${job.account ? '<div class="tools">' + link("connect", "Reconnect") + link("switch", "Switch account") + "</div>" : action("connect", "Connect Google", !ready())}`
 }
 ${
   authorized
     ? `<div class="tools"><small>${searched} / ${all.length} searched</small>${searched < all.length && !busy ? link("search", "Search " + Math.min(20, all.length - searched)) : ""}</div>
 <label class="check"><input type="checkbox" id="filter" ${filter ? "checked" : ""}>Unmatched only</label>
 ${indexes
   .slice(page * 10, page * 10 + 10)
   .map((i) => choices(all[i], i))
   .join("")}
 <div class="tools">${page ? link("prev", "Previous") : ""}${indexes.length > 10 ? "<small>Page " + (page + 1) + " / " + Math.ceil(indexes.length / 10) + "</small>" : ""}${indexes.length > (page + 1) * 10 ? link("next", "Next") : ""}</div>
 ${ticket('<div class="tools"><span>' + picked + " matched</span><span>" + (all.length - picked) + " skipped</span></div>" + action("confirm", "Review transfer", !picked || searched !== all.length))}`
     : ""
 }`;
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
  let total = 0,
    likes = 0;
  const rows = job.source
    .map((l, i) => {
      const n = planned(job, l).length;
      total += n;
      if (l.liked) likes += n;
      const name = esc(l.name);
      const target = job.targets[i];
      return `<div class="row">${icon(i, l.liked)}<span>${target ? '<a target="_blank" rel="noreferrer" href="https://www.youtube.com/playlist?list=' + encodeURIComponent(target) + '">' + name + " ↗</a>" : name}</span><small>${job.cursors[i] || 0} / ${n}</small></div>`;
    })
    .join("");
  const done = Object.values(job.cursors).reduce((a, b) => a + b, 0);
  const locked = !!job.pending || !!job.rejected;
  const skipped = job.skipped?.reduce((n, s) => n + s.count, 0) || 0;
  return `<h1>${finished ? (demo ? "Sample complete." : skipped ? "Finished with skips." : "Transfer complete.") : busy ? "Transferring…" : "Ready to go?"}</h1>
 ${route}<p>${demo ? "Sample only. Nothing will be sent." : "YouTube channel · <strong>" + esc(job.account!.name) + "</strong>. Playlists are private. Only music recognized by YouTube will appear in YouTube Music."}</p>
 <div class="lists">${rows}</div>
 ${skipped ? "<p>" + skipped + " skipped actions. " + (job.skipped || []).map((s) => esc(job.source[s.list].name) + " #" + (s.index + 1)).join(", ") + "</p>" : ""}
 ${ticket(`<div class="tools"><span>${done} / ${total} actions</span><span>${likes} likes</span></div>
 ${
   finished
     ? action("clear", "Start over")
     : locked && !busy
       ? recovery(job)
       : `<label class="check"><input type="checkbox" id="confirm" ${consent ? "checked" : ""} ${busy ? "disabled" : ""}>I approve creating the selected private playlists${likes ? " and liking " + likes + " videos on YouTube" : ""}.</label>
 ${action("transfer", demo ? "Simulate transfer" : done ? "Resume transfer" : "Start transfer", !consent)}`
 }`)}`;
}
function draw() {
  const old = document.querySelector(".lists")?.scrollTop || 0;
  const locked =
    !!state.job.pending ||
    !!state.job.rejected ||
    Object.keys(state.job.targets).length ||
    Object.keys(state.job.cursors).length;
  const back = state.step > 1 && !locked && !state.finished;
  const main = [importView, chooseView, reviewView, transferView][
    state.step - 1
  ]();
  app.innerHTML = `<article><header>${logo}TuneFerry<small>${state.demo ? "SAMPLE · " : ""}0${state.step} / 04</small></header>
 <div class="progress">${[1, 2, 3, 4].map((n) => '<i class="' + (n <= state.step ? "lit" : "") + '"></i>').join("")}</div>
 ${warning ? '<p role="alert">' + esc(warning) + "</p>" : ""}
 ${busy ? '<div class="tools" role="status">Working… <button class="link" data-act="pause">Pause</button></div>' : ""}
 ${main}</article>
 <footer>${back ? link("back", "← Back") : "<span>Runs on this device</span>"}${state.step > 1 ? link("reset", "Clear local data") : ""}</footer>`;
  const list = document.querySelector(".lists");
  if (list) list.scrollTop = old;
}
async function task(fn: () => Promise<void>) {
  if (busy) return;
  busy = true;
  stop = false;
  warning = "";
  draw();
  try {
    await fn();
    await persist();
  } catch (e) {
    warning = e instanceof Error ? e.message : "Something went wrong.";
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
  if (el.dataset.match !== undefined)
    state.job.matches[key(tracks()[+el.dataset.match])].selected = el.value;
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
  if (id === "pause") {
    stop = true;
    return;
  }
  const existing =
    document.querySelector<HTMLInputElement>("#existing")?.value || "";
  if (
    id === "reset" &&
    !confirm(
      "Clear this transfer on this device? Your online playlists will stay unchanged.",
    )
  )
    return;
  void task(async () => {
    const job = state.job;
    switch (id) {
      case "clear":
      case "reset":
        if (!state.demo && ready())
          await chrome.identity.clearAllCachedAuthTokens();
        state = fresh();
        page = 0;
        filter = "";
        consent = false;
        break;
      case "demo":
        useSource(preview(), true);
        break;
      case "all":
        state.chosen =
          state.chosen.length === job.source.length
            ? []
            : job.source.map((_, i) => i);
        break;
      case "review": {
        state.library = job.source;
        job.source = state.library.filter((_, i) => state.chosen.includes(i));
        if (state.demo)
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
        if (state.step === 2) {
          state = fresh();
          filter = "";
          page = 0;
        } else if (state.step === 3) {
          const source = state.library || job.source;
          delete state.library;
          job.source = source;
          state.step = 2;
        } else state.step = 3;
        consent = false;
        break;
      case "connect":
        await connect(job, await destination());
        break;
      case "switch":
        await chrome.identity.clearAllCachedAuthTokens();
        delete job.account;
        consent = false;
        break;
      case "search":
        await connect(job, api);
        for (const t of tracks()
          .filter((t) => !job.matches[key(t)])
          .slice(0, 20)) {
          if (stop) break;
          job.matches[key(t)] = suggest(t, await api.search(t));
          await persist();
          draw();
        }
        break;
      case "prev":
        page--;
        break;
      case "next":
        page++;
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
          await dest.checkTarget(
            playlistId,
            job.account!.id,
            job.source[job.pending.list].name,
          );
        }
        resolveWrite(job, id, playlistId);
        consent = false;
        break;
      }
      case "transfer":
        if (!consent || job.pending || job.rejected) return;
        if (state.demo)
          job.source.forEach(
            (l, i) => (job.cursors[i] = planned(job, l).length),
          );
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
        state.finished = job.source.every(
          (l, i) => (job.cursors[i] || 0) === planned(job, l).length,
        );
        break;
    }
  });
};
navigator.locks.request(
  "tuneferry-session",
  { ifAvailable: true },
  async (lock) => {
    if (!lock) {
      app.innerText =
        "TuneFerry is already open. Close the other tab and reload.";
      return;
    }
    try {
      state = (await restore()) || fresh();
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
