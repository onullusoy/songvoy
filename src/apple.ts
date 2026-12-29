import type { Collection, Track } from "./archive.ts";

// Read only the fields needed to identify music. Ignore file locations, account
// fields and artwork, and never resolve a DTD or user-defined entities.
function fields(dict: Element | undefined): Map<string, Element> {
  const values = new Map<string, Element>();
  if (dict?.localName === "dict")
    for (
      let node = dict.firstElementChild;
      node;
      node = node.nextElementSibling
    ) {
      if (node.localName !== "key" || !node.nextElementSibling)
        throw Error("Invalid Apple Music dictionary.");
      const key = node.textContent!;
      node = node.nextElementSibling;
      values.set(key, node);
    }
  return values;
}

export function readApple(xml: string, name: string, reserve: () => void) {
  const body = xml.replace(
    /<!DOCTYPE\s+plist\s+PUBLIC\s+"[^"]*"\s+"[^"]*"\s*>/i,
    "",
  );
  if (/<!ENTITY|<!DOCTYPE/i.test(body))
    throw Error("Unsupported XML declarations. Use an Apple Music export.");
  const doc = new DOMParser().parseFromString(body, "application/xml");
  if (
    doc.doctype ||
    doc.documentElement.localName !== "plist" ||
    doc.querySelector("parsererror")
  )
    throw Error("Choose an Apple Music playlist or library XML file.");
  const root = fields(doc.documentElement.firstElementChild ?? undefined);
  const tracks = new Map<string, Track>();
  for (const [id, item] of fields(root.get("Tracks"))) {
    reserve();
    const row = fields(item);
    const get = (k: string) => row.get(k)?.textContent?.trim();
    const title = get("Name"),
      artist = get("Artist"),
      album = get("Album"),
      durationMs = Number(get("Total Time"));
    if (
      !title ||
      !artist ||
      ["Podcast", "Movie", "TV Show", "Music Video", "Audiobook"].some(
        (k) => row.get(k)?.localName === "true",
      )
    )
      continue;
    tracks.set(id, {
      title,
      artist,
      ...(album && { album }),
      ...(Number.isSafeInteger(durationMs) && durationMs > 0 && { durationMs }),
    });
  }
  const playlists = root.get("Playlists");
  const result: Collection[] = [];
  if (!playlists && tracks.size)
    return [{ name, liked: false, skipped: 0, tracks: [...tracks.values()] }];
  for (const node of playlists?.children ?? []) {
    const playlist = fields(node);
    const items = playlist.get("Playlist Items");
    if (!items || playlist.get("Folder")?.localName === "true") continue;
    const list: Collection = {
      name: playlist.get("Name")?.textContent?.trim() || name,
      liked: false,
      skipped: 0,
      tracks: [],
    };
    for (const item of items.children) {
      reserve();
      const track = tracks.get(
        fields(item).get("Track ID")?.textContent?.trim() || "",
      );
      if (track) list.tracks.push(track);
      else list.skipped++;
    }
    if (list.tracks.length) result.push(list);
  }
  if (!result.length)
    throw Error(
      "No songs with titles and artists found in the Apple Music XML.",
    );
  return result;
}
