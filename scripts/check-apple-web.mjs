import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const root = "https://songvoy.test/";
const entries = [];
const writes = [];
const failed = [];
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => failed.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const json = (data) => route.fulfill({ json: { data } });
    if (req.url() === root + "api/apple-developer-token")
      return route.fulfill({ json: { developerToken: "mock-developer" } });
    if (
      req.url().startsWith(root) &&
      ["/", "/app.css", "/app.js", "/icon.png"].includes(path)
    )
      return route.fulfill({
        path:
          "artifacts/web-fixture/" +
          (path === "/" ? "index.html" : path.slice(1)),
      });
    if (url.origin === "https://js-cdn.music.apple.com")
      return route.fulfill({
        contentType: "text/javascript",
        body: 'window.MusicKit={configure:async()=>({authorize:async()=>"mock-user",unauthorize:async()=>{}})}',
      });
    if (url.origin === "https://api.music.apple.com") {
      const list = {
        type: "library-playlists",
        id: "p.one",
        attributes: { name: "Garden", isPublic: false, canEdit: true },
      };
      const song = {
        type: "songs",
        id: "123",
        attributes: { name: "Rain", artistName: "Dawn" },
      };
      if (req.method() === "POST") {
        writes.push(req.postDataJSON());
        if (path === "/v1/me/library/playlists")
          return route.fulfill({ status: 201, json: { data: [list] } });
        if (path === "/v1/me/library/playlists/p.one/tracks") {
          entries.push(song);
          return route.fulfill({ status: 204 });
        }
      } else {
        if (path === "/v1/me/storefront")
          return json([{ id: "us", type: "storefronts" }]);
        if (path === "/v1/catalog/us/search")
          return route.fulfill({
            json: { results: { songs: { data: [song] } } },
          });
        if (path === "/v1/me/library/playlists/p.one/tracks")
          return json(entries);
        if (
          [
            "/v1/me/library/playlists/p.one",
            "/v1/me/library/playlists",
          ].includes(path)
        )
          return json([list]);
      }
    }
    failed.push(url.origin + path);
    return route.abort();
  });
  const click = async (id) => {
    await page.locator('[data-act="' + id + '"]').click();
    await page.locator("[role=status]").waitFor({ state: "hidden" });
  };
  await page.goto(root);
  await page
    .locator("#files")
    .setInputFiles({
      name: "Garden.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("title,artist\nRain,Dawn\nRain,Dawn"),
    });
  await page.selectOption("#destination", "apple");
  await click("review");
  await click("connect");
  await click("search");
  await page.getByText("1 matched").waitFor();
  await click("confirm");
  assert.deepEqual(writes, []);
  assert(await page.locator('[data-act="transfer"]').isDisabled());
  await page.locator("#confirm").check();
  await click("transfer");
  await page.getByText("Transfer complete.").waitFor();
  await page.getByText("Verified", { exact: true }).waitFor();
  assert.deepEqual(writes, [
    { attributes: { name: "Garden", isPublic: false } },
    ...Array(2).fill({ data: [{ id: "123", type: "songs" }] }),
  ]);
  await click("clear");
  await page.getByText("Import from account").click();
  await click("read-apple");
  await page.getByText("0 selected").waitFor();
  await page.getByText("Garden", { exact: true }).waitFor();
  assert.deepEqual(failed, []);
  console.log(
    "Simulated MusicKit connection, catalog, consent, private creation, repeated tracks, verification and read-back passed.",
  );
} finally {
  await browser.close();
}
