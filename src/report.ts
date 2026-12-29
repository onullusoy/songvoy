import { included, isSkipped, key, type Transfer } from "./transfer.ts";
import { musicSearch, type Guide } from "./guide.ts";

export function cell(text: string) {
  const safe = /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]|^[\r\n\t]/u.test(text)
    ? "'" + text
    : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function report(job: Transfer, guide?: Guide) {
  const apple = job.destination === "apple";
  let position = 0;
  const rows = [
    [
      "Playlist",
      "Position",
      "Artist",
      "Title",
      "Status",
      "Spotify",
      apple ? "Apple Music" : "YouTube",
      "Destination",
    ],
  ];
  job.source.forEach((list, i) => {
    if (!included(job, i)) return;
    let index = 0;
    const seen = new Set<string>();
    const target = job.targets[i]
      ? (apple ? "" : "https://www.youtube.com/playlist?list=") +
        encodeURIComponent(job.targets[i])
      : "";
    list.tracks.forEach((track, j) => {
      const mark = guide?.marks[position++];
      const match = guide ? undefined : job.matches[key(track)],
        id = match?.selected;
      const duplicate = list.liked && id && seen.has(id);
      const status = !match
        ? "Waiting"
        : match.undecided
          ? "Review"
          : !id
            ? match.choices.length
              ? "Skipped"
              : "Unmatched"
            : duplicate
              ? "Duplicate like"
              : isSkipped(job, i, index)
                ? "Skipped"
                : job.rejected?.list === i &&
                    (job.rejected.create || job.rejected.index === index)
                  ? "Rejected"
                  : job.pending?.list === i &&
                      (job.pending.create || job.pending.index === index)
                    ? "Unconfirmed"
                    : index < (job.cursors[i] || 0)
                      ? job.verified?.[i]
                        ? "Verified"
                        : "Completed"
                      : "Ready";
      if (id && !duplicate) {
        seen.add(id);
        index++;
      }
      const source = /^spotify:track:([a-zA-Z0-9]+)$/.exec(track.uri || "");
      rows.push([
        list.name,
        String(j + 1),
        track.artist,
        track.title,
        guide
          ? mark === "added"
            ? "Marked done"
            : mark === "skipped"
              ? "Skipped"
              : "Waiting"
          : status,
        source ? "https://open.spotify.com/track/" + source[1] : "",
        apple
          ? id
            ? "https://music.apple.com/song/" + encodeURIComponent(id)
            : ""
          : guide
            ? musicSearch(track)
            : id
              ? "https://www.youtube.com/watch?v=" + encodeURIComponent(id)
              : "https://www.youtube.com/results?search_query=" +
                encodeURIComponent(track.artist + " " + track.title),
        target,
      ]);
    });
    if (list.skipped)
      rows.push([
        list.name,
        "",
        "",
        "",
        list.skipped + " skipped at import",
        "",
        "",
        target,
      ]);
  });
  return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
