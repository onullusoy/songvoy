import type { Collection, Track } from "./archive.ts";

export type Candidate = {
  id: string;
  title: string;
  channel: string;
  durationMs?: number;
  album?: string;
};
export type Account = { id: string; name: string };
export type Match = {
  choices: Candidate[];
  selected: string;
  undecided?: boolean;
};
export type Transfer = {
  destination?: "apple" | "youtube";
  source: Collection[];
  excluded?: number[];
  quota?: string;
  verified?: Record<number, boolean>;
  conflict?: number;
  abandoned?: number[];
  matches: Record<string, Match>;
  account?: Account;
  targets: Record<number, string>;
  cursors: Record<number, number>;
  rejected?: { list: number; index: number; create: boolean };
  skipped?: { list: number; index: number; count: number }[];
  pending?: { list: number; index: number; create: boolean };
};
export type Destination = {
  verify?(
    id: string,
    owner: string,
    title: string,
    expected: string[],
  ): Promise<void>;
  account(): Promise<Account>;
  search(track: Track): Promise<Candidate[]>;
  create(name: string): Promise<string>;
  append(playlist: string, video: string): Promise<void>;
  like(video: string): Promise<void>;
};
export function key(t: Track) {
  if (t.legacyKey) return t.legacyKey;
  if (t.videoId) return "youtube:" + t.videoId;
  if (/^spotify:track:[A-Za-z0-9]+$/.test(t.uri || "")) return t.uri!;
  return JSON.stringify([
    t.uri || "",
    t.title,
    t.artist,
    t.album || "",
    t.durationMs || 0,
  ]);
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
  const rank = (c: Candidate) => {
    const official = normalize(c.channel).replace(/ topic$/, "") === artist;
    const exact = [title, artist + " " + title].includes(normalize(c.title));
    const gap =
      track.durationMs && c.durationMs
        ? Math.abs(track.durationMs - c.durationMs)
        : undefined;
    const album =
      track.album && c.album
        ? normalize(track.album) === normalize(c.album)
        : undefined;
    const compatible = gap === undefined || gap <= 5000;
    return {
      safe: !!(
        title &&
        artist &&
        exact &&
        official &&
        compatible &&
        album !== false
      ),
      score:
        Number(exact) * 8 +
        Number(official) * 4 +
        Number(album === true) * 2 +
        Number(gap !== undefined && compatible),
    };
  };
  const ranked = [...choices].sort((a, b) => rank(b).score - rank(a).score);
  const hits = ranked.filter((c) => rank(c).safe);
  const selected = hits.length === 1 ? hits[0].id : "";
  return {
    choices: ranked,
    selected,
    undecided: !selected && !!choices.length,
  };
}
export function started(job: Transfer, i: number) {
  return (
    !!job.targets[i] ||
    !!job.cursors[i] ||
    job.pending?.list === i ||
    job.rejected?.list === i
  );
}
export function included(job: Transfer, i: number) {
  return started(job, i) || !job.excluded?.includes(i);
}
export function reviewed(job: Transfer, list: Collection) {
  return list.tracks.every((t) => {
    const match = job.matches[key(t)];
    return match && !match.undecided;
  });
}
export function migrate(job: Transfer) {
  // Retain legacy keys for occurrences whose previous selections may differ.
  for (const list of job.source)
    for (const t of list.tracks) {
      const old = JSON.stringify([
        t.uri || "",
        t.title,
        t.artist,
        t.album || "",
      ]);
      const previous = JSON.stringify([
        t.uri || "",
        t.title,
        t.artist,
        t.album || "",
        t.durationMs || 0,
      ]);
      if (job.matches[old]) t.legacyKey = old;
      else if (t.videoId && job.matches[previous]) t.legacyKey = previous;
    }
}
export function isSkipped(job: Transfer, list: number, index: number) {
  return job.skipped?.some(
    (s) => s.list === list && index >= s.index && index < s.index + s.count,
  );
}
export function planned(job: Transfer, list: Collection) {
  const videos = list.tracks
    .map((t) => job.matches[key(t)]?.selected)
    .filter(Boolean);
  return list.liked ? [...new Set(videos)] : videos;
}
export class AccountMismatch extends Error {}
export async function connect(job: Transfer, api: Destination) {
  const account = await api.account();
  if (job.account && job.account.id !== account.id)
    throw new AccountMismatch(
      "Destination account changed. Reconnect the original account.",
    );
  job.account = account;
}
export class PlaylistMismatch extends Error {}
export function abandon(job: Transfer) {
  const i = job.conflict;
  if (i === undefined) throw Error("No playlist conflict.");
  const index = job.cursors[i] || 0;
  const n = planned(job, job.source[i]).length;
  if (index < n)
    (job.skipped ??= []).push({ list: i, index, count: n - index });
  job.cursors[i] = n;
  (job.abandoned ??= []).push(i);
  delete job.conflict;
}
export async function run(
  job: Transfer,
  api: Destination,
  save: () => Promise<void>,
  stop: () => boolean,
) {
  if (!job.account) throw Error("Connect a destination account first.");
  if (job.rejected) throw Error("Resolve the rejected write first.");
  if (job.pending)
    throw Error(
      "A previous write is unconfirmed. Check your destination before continuing.",
    );
  await connect(job, api);
  // Mark the next write durably. A connection loss must not silently duplicate it.
  for (const [i, list] of job.source.entries()) {
    if (!included(job, i) || job.abandoned?.includes(i) || !reviewed(job, list))
      continue;
    const ids = planned(job, list);
    if (!ids.length) continue;
    const verify = async () => {
      if (!api.verify || !job.targets[i] || stop()) return;
      const expected = ids
        .slice(0, job.cursors[i] || 0)
        .filter((_, j) => !isSkipped(job, i, j));
      try {
        await api.verify(job.targets[i], job.account!.id, list.name, expected);
      } catch (error) {
        if (error instanceof PlaylistMismatch) {
          job.conflict = i;
          await save();
        }
        throw error;
      }
      if (job.conflict === i) delete job.conflict;
      if (job.cursors[i] === ids.length) {
        (job.verified ??= {})[i] = true;
        await save();
      }
    };
    if (job.cursors[i] === ids.length) {
      if (!job.verified?.[i]) await verify();
      continue;
    }
    if (job.targets[i]) await verify();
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
      if (stop()) {
        delete job.pending;
        await save();
        return;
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
    await verify();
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
