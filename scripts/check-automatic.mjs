import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";

export async function checkAutomatic(page, click, screen, web = false) {
  if (!web)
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
  if (web)
    await page
      .context()
      .route("https://accounts.google.com/gsi/client", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `
    window.google={accounts:{oauth2:{initTokenClient:({callback,scope,client_id})=>({
      requestAccessToken(){
        const mode=window.grantMode;
        if(!client_id.endsWith(".apps.googleusercontent.com")||scope!=="https://www.googleapis.com/auth/youtube.force-ssl") throw Error("OAuth configuration");
        callback(mode==="deny"?{error:"access_denied"}:{scope,access_token:mode==="other"?"other":"synthetic",expires_in:3600});
      }
    })}}};`,
        }),
      );
  await page
    .context()
    .route(
      web ? "https://youtube.googleapis.com/**" : /^https?:/,
      async (route) => {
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
          // Simulate a committed write followed by an unreadable response.
          if (web && inserted.length === 1)
            return route.fulfill({
              status: 200,
              contentType: "application/json",
              body: "{",
            });
          return send({ id: "item" });
        }
        if (web)
          assert.match(
            req.headers().authorization,
            /^Bearer (synthetic|other)$/,
          );
        if (op === "channels")
          return send({
            items: [
              req.headers().authorization === "Bearer other"
                ? { ...channel, id: "other-channel" }
                : channel,
            ],
          });
        if (web && op === "playlists" && url.searchParams.get("mine"))
          return send({ items: [{ ...playlist, id: "source" }] });
        if (
          web &&
          op === "playlistItems" &&
          url.searchParams.get("playlistId") === "source"
        )
          return send({
            items: [
              {
                snippet: {
                  title: "Takeout",
                  videoOwnerChannelTitle: "Artist - Topic",
                  resourceId: { videoId: "video074321" },
                },
              },
            ],
          });
        if (
          web &&
          op === "videos" &&
          url.searchParams.get("id") === "video074321"
        )
          return send({
            items: [
              {
                id: "video074321",
                snippet: { title: "Takeout", channelTitle: "Artist - Topic" },
              },
            ],
          });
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
      },
    );
  const mock = () =>
    web
      ? Promise.resolve()
      : page.evaluate(() => {
          chrome.identity.getAuthToken = async () => ({ token: "synthetic" });
        });
  await mock();
  if (!web)
    await page.getByText(/Google may show an unverified app warning/).waitFor();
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
  if (web) {
    await page.evaluate(() => (window.grantMode = "deny"));
    await click("connect");
    await page.getByText(/permission was not granted/).waitFor();
    await page.evaluate(() => (window.grantMode = "ok"));
  }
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
  if (web) {
    await page.evaluate(() => (window.grantMode = "other"));
    await page.locator("#confirm").check();
    await click("transfer");
    await page.getByText(/account changed/).waitFor();
    assert.deepEqual(writes, []);
    await page.evaluate(() => (window.grantMode = "ok"));
    await click("back");
    await click("connect");
    await click("confirm");
  }
  await page.locator("#confirm").check();
  await screen("confirm");
  await click("transfer");
  if (web) {
    await page.getByText("Already added").waitFor();
    await page.reload();
    await page.getByText("Already added").waitFor();
    await page.evaluate(() => (window.grantMode = "other"));
    await click("applied");
    await page.getByText(/account changed/).waitFor();
    assert.equal(inserted.length, 1);
    assert.equal(await page.locator('[data-act="back"]').count(), 0);
    await page.evaluate(() => (window.grantMode = "ok"));
    await click("applied");
    await page.locator("#confirm").check();
    await click("transfer");
  }
  await page.getByText("Transfer complete.").waitFor();
  assert.deepEqual(inserted, [...songs.map((_, i) => "vid" + i), "vid0"]);
  assert.deepEqual(writes, [
    "playlists",
    ...inserted.map(() => "playlistItems"),
  ]);
  await page.getByText("Verified", { exact: true }).waitFor();
  console.log(
    (web ? "Web beta" : "Automatic ZIP") +
      " passed with intercepted requests: one search run, 25 unique queries, one uncertain match skipped, 25 ordered entries, private playlist, explicit consent and verification.",
  );
}
