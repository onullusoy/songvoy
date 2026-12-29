import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";

export async function checkAutomatic(page, click, screen) {
  assert.equal(
    new URL(page.url()).hostname,
    "bbblfhbmiagjhifglgckddiejejbkoge",
  );
  const queries = [],
    inserted = [],
    writes = [];
  const songs = Array.from({ length: 24 }, (_, i) => "Song " + (i + 1));
  const order = [...songs, songs[0], "Uncertain"];
  const channel = { id: "test-channel", snippet: { title: "Test channel" } };
  const playlist = {
    id: "test-list",
    snippet: { title: "Night train", channelId: channel.id },
    status: { privacyStatus: "private" },
  };
  await page.context().route(/^https?:/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(url.origin, "https://youtube.googleapis.com");
    const op = url.pathname.split("/v3/")[1];
    const send = (json) => route.fulfill({ json });
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      writes.push(op);
      if (op === "playlists") {
        assert.equal(body.status.privacyStatus, "private");
        assert.equal(body.snippet.title, playlist.snippet.title);
        return send({ id: playlist.id });
      }
      assert.equal(op, "playlistItems");
      assert.equal(body.snippet.playlistId, playlist.id);
      inserted.push(body.snippet.resourceId.videoId);
      return send({ id: "item" });
    }
    if (op === "channels") return send({ items: [channel] });
    if (op === "search") {
      const title = url.searchParams.get("q").slice("Artist ".length);
      queries.push(title);
      if (title === "Uncertain")
        return send({
          items: [
            {
              id: { videoId: "cover" },
              snippet: { title, channelTitle: "Cover band" },
            },
            {
              id: { videoId: "live" },
              snippet: {
                title: "Uncertain (Live)",
                channelTitle: "Artist - Topic",
              },
            },
          ],
        });
      return send({
        items: [
          {
            id: { videoId: "vid" + songs.indexOf(title) },
            snippet: {
              title,
              channelTitle: "Artist - Topic",
            },
          },
        ],
      });
    }
    if (op === "videos")
      return send({
        items: [
          { id: "cover", contentDetails: { duration: "PT3M" } },
          { id: "live", contentDetails: { duration: "PT3M16S" } },
        ],
      });
    if (op === "playlists") return send({ items: [playlist] });
    assert.equal(op, "playlistItems");
    return send({
      items: inserted.map((videoId, position) => ({
        snippet: { position, resourceId: { videoId } },
      })),
    });
  });
  const mock = () =>
    page.evaluate(() => {
      chrome.identity.getAuthToken = async () => ({ token: "synthetic" });
    });
  await mock();
  await page.getByText(/Only approved Google test accounts/).waitFor();
  await screen("import");
  const zip = zipSync({
    "Playlist1.json": strToU8(
      JSON.stringify({
        playlists: [
          {
            name: playlist.snippet.title,
            items: order.map((trackName) => ({
              track: {
                artistName: "Artist",
                trackName,
                ...(trackName === "Uncertain" ? { durationMs: 180000 } : {}),
              },
            })),
          },
        ],
      }),
    ),
  });
  await page.locator("#files").setInputFiles({
    name: "spotify.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await page.getByText("Automatic transfer").waitFor();
  await screen("choose");
  await click("inspect");
  const modal = page.getByRole("dialog");
  await modal.getByText(/25 unique tracks/).waitFor();
  await modal.getByRole("button", { name: "Next" }).click();
  assert.equal(await modal.locator("li").count(), 6);
  await modal.getByRole("checkbox").check();
  await modal.getByText("2 of 26").waitFor();
  await screen("duplicates");
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached" });
  assert.deepEqual(queries, []);
  await click("review");
  await click("connect");
  await page.getByText("Test channel").waitFor();
  await click("search");
  await page.getByText("Skip uncertain").waitFor();
  assert.deepEqual(queries, [...songs, "Uncertain"]);
  assert.deepEqual(writes, []);
  await page.locator("#review-query").fill("Song 1");
  await page.locator(".uses summary").first().click();
  await page.getByText("Tracks 1, 25").waitFor();
  await page.locator("#review-query").fill("");
  await click("needs-review");
  assert.equal(await page.locator("#review-status").inputValue(), "review");
  await click("reset-review");
  assert.equal(await page.locator("#review-status").inputValue(), "");
  await page.locator("#review-status").selectOption("missing");
  await page.getByText("Channel name differs from the artist").waitFor();
  await page.getByText("Title adds “live”").waitFor();
  await page.getByText("16 s longer").waitFor();
  await screen("review");
  await page.locator("[data-match]").selectOption("live");
  await page.getByText("25 matched").waitFor();
  await click("undo-choice");
  await page.getByText("Skip uncertain").waitFor();
  await click("skip-uncertain");
  await click("undo-choice");
  await page.getByText("Skip uncertain").waitFor();
  await click("redo-choice");
  assert.deepEqual(writes, []);
  assert.equal(queries.length, 25);
  await page.reload();
  await mock();
  await page.getByText("Review transfer").waitFor();
  await click("confirm");
  assert.deepEqual(writes, []);
  assert(await page.locator('[data-act="transfer"]').isDisabled());
  await page.getByText("25 tracks", { exact: true }).waitFor();
  await page.locator("#confirm").check();
  await screen("confirm");
  await click("transfer");
  await page.getByText("Transfer complete.").waitFor();
  assert.deepEqual(inserted, [...songs.map((_, i) => "vid" + i), "vid0"]);
  assert.deepEqual(writes, [
    "playlists",
    ...inserted.map(() => "playlistItems"),
  ]);
  await page.getByText("Verified", { exact: true }).waitFor();
  console.log(
    "Automatic ZIP passed with intercepted requests: one search run, 25 unique queries, one uncertain match skipped, 25 ordered entries, private playlist, explicit consent and verification.",
  );
}
