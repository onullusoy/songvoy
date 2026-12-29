import type { Track } from "./archive.ts";
const letters: Record<string, string> = {
  ı: "i",
  ł: "l",
  ø: "o",
  đ: "d",
  ð: "d",
  þ: "th",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  "’": "'",
  "‘": "'",
};
export function fold(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[ıłøđðþßæœ’‘]/g, (c) => letters[c]);
}
// Track text does not change after import, so each song is folded only once.
const searchable = new WeakMap<Track, string>();
export function haystack(track: Track) {
  let text = searchable.get(track);
  if (text === undefined) {
    const plain = fold(
      [track.title, track.artist, track.album || ""].join("\n"),
    );
    text = plain + "\n" + plain.replace(/[^\p{L}\p{N}\s]/gu, "");
    searchable.set(track, text);
  }
  return text;
}
