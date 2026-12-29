import { strToU8, zipSync } from "fflate";
import type { Collection } from "./archive.ts";
import { cell } from "./report.ts";

export function playlistCsv(list: Collection) {
  // The marker makes formula escaping reversible, even for leading apostrophes.
  const field = (text: string) =>
    cell(text.startsWith("'") ? "'" + text : text);
  const lines = [
    "title,artist,album,isrc,duration ms,video id,youtube url,playlist,songvoy escaped",
  ];
  for (const t of list.tracks) {
    const url = t.videoId
      ? "https://music.youtube.com/watch?v=" + t.videoId
      : "";
    lines.push(
      [
        t.artist ? t.title : "",
        t.artist,
        t.album || "",
        t.isrc || "",
        String(t.durationMs || ""),
        t.videoId || "",
        url,
        list.name,
        "1",
      ]
        .map(field)
        .join(","),
    );
  }
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}

export function playlistDownload(lists: Collection[]) {
  if (!lists.length || lists.some((l) => !l.tracks.length))
    throw Error("Choose loaded playlists before exporting.");
  if (lists.length > 100) throw Error("Export up to 100 playlists at a time.");
  const files: Record<string, Uint8Array> = {};
  let total = 0;
  for (const [i, list] of lists.entries()) {
    if (list.name.length * list.tracks.length > 16 * 1024 * 1024)
      throw Error(
        "This playlist is too large to export. Shorten its name or split the list.",
      );
    const slug =
      list.name
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 70)
        .replace(/^-|-$/g, "") || "playlist";
    const name =
      "songvoy-" +
      (lists.length === 1 ? "" : String(i + 1).padStart(3, "0") + "-") +
      slug +
      ".csv";
    const data = strToU8(playlistCsv(list));
    total += data.length;
    if (data.length > 16 * 1024 * 1024 || total > 48 * 1024 * 1024)
      throw Error("Export fewer tracks or playlists at a time.");
    if (lists.length === 1) return { name, data };
    files["SongVoy/" + name] = data;
  }
  return { name: "songvoy-playlists.zip", data: zipSync(files, { level: 1 }) };
}
