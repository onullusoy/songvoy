import type { Collection, Track } from "./archive.ts";

export type Candidate = { id: string; title: string; channel: string };
export type Account = { id: string; name: string };
export type Match = { choices: Candidate[]; selected: string };
export type Transfer = {
  source: Collection[];
  matches: Record<string, Match>;
  account?: Account;
  targets: Record<number, string>;
  cursors: Record<number, number>;
  rejected?: { list: number; index: number; create: boolean };
  skipped?: { list: number; index: number; count: number }[];
  pending?: { list: number; index: number; create: boolean };
};
export type Destination = {
  account(): Promise<Account>;
  search(track: Track): Promise<Candidate[]>;
  create(name: string): Promise<string>;
  append(playlist: string, video: string): Promise<void>;
  like(video: string): Promise<void>;
};
export function key(t: Track) {
  return JSON.stringify([t.uri || "", t.title, t.artist, t.album || ""]);
}
export function start(source: Collection[]): Transfer {
  return { source, matches: {}, targets: {}, cursors: {} };
}
export function unique(source: Collection[]) {
  return [
    ...new Map(
      source.flatMap((list) => list.tracks.map((t) => [key(t), t] as const)),
    ).values(),
  ];
}
function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function suggest(track: Track, choices: Candidate[]): Match {
  const title = normalize(track.title),
    artist = normalize(track.artist);
  const hits = choices.filter((c) => {
    const official = normalize(c.channel).replace(/ topic$/, "") === artist;
    return (
      title &&
      artist &&
      official &&
      [title, artist + " " + title].includes(normalize(c.title))
    );
  });
  return { choices, selected: hits.length === 1 ? hits[0].id : "" };
}
export function planned(job: Transfer, list: Collection) {
  const videos = list.tracks
    .map((t) => job.matches[key(t)]?.selected)
    .filter(Boolean);
  return list.liked ? [...new Set(videos)] : videos;
}
export async function connect(job: Transfer, api: Destination) {
  const account = await api.account();
  if (job.account && job.account.id !== account.id)
    throw Error("YouTube channel changed. Reconnect the original channel.");
  job.account = account;
}
export async function run(
  job: Transfer,
  api: Destination,
  save: () => Promise<void>,
  stop: () => boolean,
) {
  if (!job.account) throw Error("Connect a YouTube channel first.");
  if (job.rejected) throw Error("Resolve the rejected write first.");
  if (job.pending)
    throw Error(
      "A previous write is unconfirmed. Check YouTube before continuing.",
    );
  await connect(job, api);
  // Mark the next write durably. A connection loss must not silently duplicate it.
  for (const [i, list] of job.source.entries()) {
    const ids = planned(job, list);
    if (!ids.length || job.cursors[i] === ids.length) continue;
    const write = async (
      index: number,
      create: boolean,
      action: () => Promise<void>,
    ) => {
      job.pending = { list: i, index, create };
      try {
        await save();
      } catch (error) {
        delete job.pending;
        throw error;
      }
      try {
        await action();
      } catch (error) {
        if (error instanceof RejectedWrite) {
          if (error instanceof ItemRejected) job.rejected = job.pending;
          delete job.pending;
          await save();
        }
        throw error;
      }
      delete job.pending;
      await save();
    };
    if (stop()) return;
    if (!list.liked && !job.targets[i]) {
      await write(0, true, async () => {
        job.targets[i] = await api.create(list.name);
      });
    }
    for (let j = job.cursors[i] || 0; j < ids.length; j++) {
      if (stop()) return;
      await write(j, false, async () => {
        if (list.liked) await api.like(ids[j]);
        else await api.append(job.targets[i], ids[j]);
        job.cursors[i] = j + 1;
      });
    }
  }
}
export class RejectedWrite extends Error {}

export class ItemRejected extends RejectedWrite {}
export function resolveWrite(
  job: Transfer,
  decision: "retry" | "skip" | "applied",
  playlistId?: string,
) {
  const failed = job.pending || job.rejected;
  if (!failed) throw Error("No action to resolve.");
  const { list, index, create } = failed;
  if (decision === "skip") {
    const count = create ? planned(job, job.source[list]).length : 1;
    (job.skipped ??= []).push({ list, index, count });
    job.cursors[list] = index + count;
  }
  if (decision === "applied") {
    if (!job.pending) throw Error("This write was rejected.");
    if (create) {
      if (!playlistId) throw Error("Select the created playlist first.");
      job.targets[list] = playlistId;
    } else job.cursors[list] = index + 1;
  }
  delete job.pending;
  delete job.rejected;
}
