import type { Collection } from "./archive.ts";
import type { Transfer } from "./transfer.ts";
import { inspectSelection } from "./library.ts";
import { esc } from "./art.ts";

export function openSelection(
  lists: Collection[],
  matches: Transfer["matches"],
  automatic: boolean,
) {
  const summary = inspectSelection(lists, matches);
  const modal = document.createElement("dialog");
  modal.className = "inspector";
  modal.setAttribute("aria-labelledby", "preview-title");
  const metric = (n: number, name: string) =>
    `<div><strong>${n.toLocaleString("en")}</strong><small>${name}</small></div>`;
  modal.innerHTML = `
    <form method="dialog" class="tools"><h2 id="preview-title">Your selection</h2><button class="link">Close</button></form>
    <div class="metrics">${metric(summary.total, "Entries")}${metric(summary.distinct, "Unique tracks")}${metric(summary.repeats, "Extra copies")}</div>
    ${summary.unloaded ? `<p>${summary.unloaded} not yet loaded. Counts include loaded tracks only.</p>` : ""}
    ${summary.skipped ? `<p>${summary.skipped} unsupported or unavailable items left out at import.</p>` : ""}
    <p>${automatic ? `New searches needed for ${summary.distinct - summary.cached} unique tracks. ` : ""}Repeated songs keep their order in playlists.</p>
    <input type="search" class="finder" aria-label="Search tracks" placeholder="Track, artist or album" autofocus>
    <div class="tools"><label class="check"><input type="checkbox" ${summary.repeats ? "" : "disabled"}>Repeated only</label><small aria-live="polite"></small></div>
    <ol class="track-preview"></ol>
    <nav class="tools" aria-label="Tracks"><button class="link">Previous</button><small></small><button class="link">Next</button></nav>`;
  const search = modal.querySelector<HTMLInputElement>('[type="search"]')!;
  const repeated = modal.querySelector<HTMLInputElement>('[type="checkbox"]')!;
  const results = modal.querySelector("ol")!;
  const navigation = modal.querySelector("nav")!;
  const [prev, next] = navigation.querySelectorAll("button");
  let page = 0,
    tracks = summary.find("", false);
  function paint() {
    const pages = Math.ceil(tracks.length / 20);
    const start = page * 20;
    results.innerHTML =
      tracks
        .slice(start, start + 20)
        .map(
          ({ track, list, position }) =>
            `<li><small>${list.skipped ? "–" : position}</small><div><strong dir="auto">${esc(track.title)}</strong><small dir="auto">${esc(track.artist)} · ${esc(list.name)}</small></div></li>`,
        )
        .join("") || "<li>No tracks found.</li>";
    results.scrollTop = 0;
    modal.querySelector("[aria-live]")!.textContent =
      tracks.length + " of " + summary.total;
    navigation.hidden = pages <= 1;
    prev.disabled = page === 0;
    next.disabled = page + 1 >= pages;
    navigation.querySelector("small")!.textContent = page + 1 + " / " + pages;
  }
  search.oninput = repeated.onchange = () => {
    tracks = summary.find(search.value, repeated.checked);
    page = 0;
    paint();
  };
  prev.onclick = () => {
    page--;
    paint();
  };
  next.onclick = () => {
    page++;
    paint();
  };
  modal.onclose = () => modal.remove();
  document.body.append(modal);
  paint();
  modal.showModal();
}
