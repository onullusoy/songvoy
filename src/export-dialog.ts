import type { Collection } from "./archive.ts";
import { playlistDownload } from "./playlist-export.ts";

const services = new Map([
  ["apple-music", "Apple Music"],
  ["youtube-music", "YouTube Music"],
  ["deezer", "Deezer"],
  ["tidal", "TIDAL"],
]);

export function openExport(lists: Collection[]) {
  const count = lists.reduce((n, l) => n + l.tracks.length, 0);
  const unknown = lists.reduce(
    (n, l) => n + l.tracks.filter((t) => !t.artist).length,
    0,
  );
  const modal = document.createElement("dialog");
  modal.className = "inspector exporter";
  modal.setAttribute("aria-labelledby", "export-title");
  modal.innerHTML = `
    <form method="dialog" class="tools"><h2 id="export-title">Export playlists</h2><button class="link">Close</button></form>
    <div class="metrics"><div><strong>${lists.length}</strong><small>Playlists</small></div><div><strong>${count.toLocaleString("en")}</strong><small>Tracks</small></div><div><strong>${lists.length > 1 ? "ZIP" : "CSV"}</strong><small>Format</small></div></div>
    <label for="destination">Destination</label>
    <select id="destination" class="finder"><option value="">Save a copy</option>${Array.from(services, ([id, label]) => '<option value="' + id + '">' + label + "</option>").join("")}</select>
    <p aria-live="polite"></p>
    ${unknown ? '<p class="notice">' + unknown + " with YouTube links only. Fill in their title and artist columns before matching in another service.</p>" : ""}
    <small>SongVoy keeps your files on this device. Only upload them if you trust the destination.</small>
    <p role="alert" hidden></p>
    <button class="primary" type="button">Download ${lists.length > 1 ? "ZIP" : "CSV"} <span aria-hidden="true">↓</span></button>`;
  const select = modal.querySelector("select")!;
  const info = modal.querySelector("p")!;
  select.onchange = () => {
    const service = services.get(select.value);
    info.innerHTML = service
      ? `${lists.length > 1 ? "Unzip the download. " : ""}In <a target="_blank" rel="noreferrer" href="https://soundiiz.com/tutorial/import-excel-to-${select.value}">Soundiiz ↗</a>, import each CSV and choose ${service}. This third-party service may require sign-in or a paid plan.`
      : "One CSV per playlist, in the original order, including repeated tracks. Reopen the download in SongVoy or choose a destination for import instructions.";
  };
  select.dispatchEvent(new Event("change"));
  modal.querySelector<HTMLButtonElement>(".primary")!.onclick = () => {
    try {
      const file = playlistDownload(lists);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([new Uint8Array(file.data)], {
          type: lists.length > 1 ? "application/zip" : "text/csv;charset=utf-8",
        }),
      );
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (error) {
      const warning = modal.querySelector<HTMLElement>("[role=alert]")!;
      warning.textContent =
        error instanceof Error ? error.message : "Export failed.";
      warning.hidden = false;
    }
  };
  modal.onclose = () => modal.remove();
  document.body.append(modal);
  modal.showModal();
}
