import { ItemRejected, RejectedWrite, type Destination } from "./transfer.ts";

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
): Destination & {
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
    const res = await fetch(
      "https://youtube.googleapis.com/youtube/v3/" +
        path +
        "?" +
        new URLSearchParams(params),
      {
        method: body === undefined ? "GET" : "POST",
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
        res.status >= 400 && res.status < 500 ? RejectedWrite : Error;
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
        [400, 403, 404].includes(res.status) &&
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
  }
  return {
    async checkTarget(id, channel, title) {
      const row = (await request("playlists", { part: "snippet,status", id }))
        .items?.[0];
      if (
        row?.snippet?.channelId !== channel ||
        row?.snippet?.title !== title ||
        row?.status?.privacyStatus !== "private"
      )
        throw Error(
          "Choose a private playlist with the same title on the connected channel.",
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
    async search(track) {
      const params = {
        part: "snippet",
        type: "video",
        videoCategoryId: "10",
        maxResults: "5",
        q: track.artist + " " + track.title,
      };
      const data = await request("search", params);
      return data.items
        .filter((item: any) => item.id?.videoId)
        .map((item: any) => ({
          id: item.id.videoId,
          title: plain(item.snippet.title),
          channel: plain(item.snippet.channelTitle),
        }));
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
