import type { Collection } from "./archive.ts";
import {
  PlaylistMismatch,
  ItemRejected,
  RejectedWrite,
  type Destination,
} from "./transfer.ts";

function plain(value: string) {
  return value.replace(
    /&(#39|quot|amp|lt|gt);/g,
    (_, name: string) =>
      ({ "#39": "'", quot: '"', amp: "&", lt: "<", gt: ">" })[name] || "",
  );
}
export function youtube(
  authorize: () => Promise<string>,
  invalidate?: (token: string) => Promise<void>,
  pause?: AbortSignal,
): Destination & {
  readPlaylists(): Promise<Collection[]>;
  checkTarget(id: string, channel: string, title: string): Promise<void>;
} {
  async function request(
    path: string,
    params: Record<string, string>,
    body?: object | null,
  ) {
    const token = await authorize().catch(() => {
      throw new RejectedWrite("Reconnect Google to continue.");
    });
    // Pause cancels reads immediately. An in-flight write may already have
    // committed remotely, so let it settle or leave the checkpoint pending.
    const read = body === undefined;
    const timeout = AbortSignal.timeout(read ? 30000 : 60000);
    const signal = read && pause ? AbortSignal.any([pause, timeout]) : timeout;
    try {
      signal.throwIfAborted();
      const res = await fetch(
        "https://youtube.googleapis.com/youtube/v3/" +
          path +
          "?" +
          new URLSearchParams(params),
        {
          method: read ? "GET" : "POST",
          signal,
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      if (!res.ok) {
        const reason = (await res.json().catch(() => null))?.error?.errors?.[0]
          ?.reason;
        const ErrorType =
          res.status >= 400 && res.status < 500 && res.status !== 408
            ? RejectedWrite
            : Error;
        if (res.status === 429 || /quota|limit/i.test(reason || ""))
          throw new ErrorType(
            "YouTube limit reached. Progress saved. Try again later.",
          );
        if (res.status === 401) {
          await invalidate?.(token).catch(() => {});
          throw new RejectedWrite(
            "Google access expired. Reconnect and try again.",
          );
        }
        if (
          body !== undefined &&
          [400, 403, 404, 409].includes(res.status) &&
          !["insufficientPermissions", "accessNotConfigured"].includes(reason)
        ) {
          throw new ItemRejected(
            "YouTube declined this change (" +
              res.status +
              "). Retry or skip it.",
          );
        }
        throw new ErrorType(
          "YouTube request failed (" +
            res.status +
            "). Check your channel and permissions.",
        );
      }
      return res.status === 204 ? {} : await res.json();
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw Error(
          read
            ? "YouTube took too long to respond. Try again to continue."
            : "YouTube did not confirm the change in time. Check the destination before retrying.",
        );
      }
      if (error instanceof TypeError) {
        throw Error(
          read
            ? "Could not reach YouTube. Check your connection and resume."
            : "Connection lost before confirmation. Check YouTube before retrying.",
        );
      }
      throw error;
    }
  }
  async function checkTarget(id: string, channel: string, title: string) {
    const row = (await request("playlists", { part: "snippet,status", id }))
      .items?.[0];
    if (
      row?.id !== id ||
      row?.snippet?.channelId !== channel ||
      row?.snippet?.title !== title ||
      row?.status?.privacyStatus !== "private"
    )
      throw new PlaylistMismatch(
        "Choose a private playlist with the same title on the connected channel.",
      );
  }
  return {
    checkTarget,
    async verify(id, owner, title, expected) {
      await checkTarget(id, owner, title);
      let offset = 0,
        pageToken = "";
      do {
        const page = await request("playlistItems", {
          part: "snippet",
          playlistId: id,
          maxResults: "50",
          ...(pageToken && { pageToken }),
        });
        if (
          !Array.isArray(page.items) ||
          (page.nextPageToken && !page.items.length)
        )
          throw Error("Incomplete YouTube playlist. Verify again later.");
        for (const item of page.items) {
          if (
            offset >= expected.length ||
            item.snippet?.position !== offset ||
            item.snippet?.resourceId?.videoId !== expected[offset++]
          )
            throw new PlaylistMismatch(
              "Playlist contents or order changed. Check YouTube before continuing.",
            );
        }
        pageToken = page.nextPageToken;
      } while (pageToken);
      if (offset !== expected.length)
        throw new PlaylistMismatch(
          "Playlist is incomplete on YouTube. Verify again later.",
        );
    },
    async account() {
      const channel = (
        await request("channels", { part: "snippet", mine: "true" })
      ).items?.[0];
      if (!channel?.id)
        throw Error("No YouTube channel was found for this account.");
      return { id: channel.id, name: channel.snippet.title };
    },
    async readPlaylists() {
      const lists: Collection[] = [];
      let count = 0;
      async function* rows(path: string, params: Record<string, string>) {
        const seen = new Set<string>();
        let pageToken = "";
        do {
          if (seen.has(pageToken))
            throw Error("Repeated YouTube page. Try again later.");
          seen.add(pageToken);
          const page = await request(path, {
            ...params,
            part: "snippet",
            maxResults: "50",
            ...(pageToken && { pageToken }),
          });
          if (!Array.isArray(page.items))
            throw Error("Incomplete YouTube playlist data.");
          yield* page.items;
          pageToken = page.nextPageToken || "";
        } while (pageToken);
      }
      for await (const row of rows("playlists", { mine: "true" })) {
        if (!row.id || !row.snippet?.title) continue;
        const list: Collection = {
          name: row.snippet.title,
          liked: false,
          skipped: 0,
          fileSource: true,
          tracks: [],
        };
        for await (const item of rows("playlistItems", {
          playlistId: row.id,
        })) {
          if (++count > 250000)
            throw Error(
              "Too many tracks. Import selected Takeout files instead.",
            );
          const snippet = item.snippet,
            videoId = snippet?.resourceId?.videoId;
          if (
            !/^[A-Za-z0-9_-]{11}$/.test(videoId || "") ||
            !snippet?.title ||
            !snippet.videoOwnerChannelTitle
          ) {
            list.skipped++;
            continue;
          }
          list.tracks.push({
            videoId,
            title: snippet.title,
            artist: snippet.videoOwnerChannelTitle.replace(/ - Topic$/i, ""),
          });
        }
        if (list.tracks.length) lists.push(list);
      }
      if (!lists.length)
        throw Error("No available playlists found on this channel.");
      return lists;
    },
    async search(track) {
      if (track.videoId) {
        const row = (
          await request("videos", { part: "snippet", id: track.videoId })
        ).items?.find((item: { id: string }) => item.id === track.videoId);
        if (row?.snippet?.title && row.snippet.channelTitle)
          return [
            {
              id: track.videoId,
              title: plain(row.snippet.title),
              channel: plain(row.snippet.channelTitle),
            },
          ];
        if (!track.artist) return [];
      }
      const params = {
        part: "snippet",
        type: "video",
        videoCategoryId: "10",
        maxResults: "5",
        q: track.artist + " " + track.title,
      };
      const data = await request("search", params);
      const candidates = data.items
        .filter((item: any) => item.id?.videoId)
        .map((item: any) => ({
          id: item.id.videoId,
          title: plain(item.snippet.title),
          channel: plain(item.snippet.channelTitle),
        }));
      if (candidates.length && (track.durationMs || track.album)) {
        const details = await request("videos", {
          part: "contentDetails,snippet",
          id: candidates.map((c: { id: string }) => c.id).join(","),
        }).catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError")
            throw error;
          throw new DetailsUnavailable(
            error instanceof Error
              ? error.message
              : "Could not check durations.",
            candidates,
          );
        });
        for (const c of candidates) {
          const row = details.items?.find(
            (item: { id: string }) => item.id === c.id,
          );
          const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
            row?.contentDetails?.duration,
          );
          if (parts)
            c.durationMs =
              (Number(parts[1] || 0) * 3600 +
                Number(parts[2] || 0) * 60 +
                Number(parts[3] || 0)) *
              1000;
          // Topic descriptions often contain the album on a separate line.
          if (
            track.album &&
            row?.snippet?.description
              ?.split(/\r?\n/)
              .some((line: string) => line.trim() === track.album)
          )
            c.album = track.album;
        }
      }
      return candidates;
    },
    async create(title) {
      const r = await request(
        "playlists",
        { part: "snippet,status" },
        { snippet: { title }, status: { privacyStatus: "private" } },
      );
      if (!r.id) throw Error("Missing YouTube playlist ID.");
      return r.id;
    },
    async append(playlistId, videoId) {
      await request(
        "playlistItems",
        { part: "snippet" },
        {
          snippet: {
            playlistId,
            resourceId: { kind: "youtube#video", videoId },
          },
        },
      );
    },
    async like(id) {
      await request("videos/rate", { id, rating: "like" }, null);
    },
  };
}

export class DetailsUnavailable extends Error {
  choices: Awaited<ReturnType<Destination["search"]>>;
  constructor(message: string, choices: DetailsUnavailable["choices"]) {
    super(message);
    this.choices = choices;
  }
}
