import { chromium } from "playwright";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  readFile,
  copyFile,
  mkdir,
  writeFile,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { strToU8, unzipSync, zipSync } from "fflate";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const files = [
  "app.js",
  "app.css",
  "index.html",
  "privacy.html",
  "background.js",
  "manifest.json",
  "fflate-license.txt",
  ...[16, 32, 48, 128].map((n) => "icons/" + n + ".png"),
].sort();
const read = (path) => readFile("dist/" + path);
const local = JSON.parse(await read("extension/manifest.json"));
const { key, ...store } = local;
const archiveOnly = !store.host_permissions?.includes(
  "https://api.spotify.com/*",
);
assert(key);
assert.equal(store.manifest_version, 3);
assert.equal(store.name, "SongVoy");
assert.equal(store.action.default_title, "Open SongVoy");
assert.equal(store.version, JSON.parse(await readFile("package.json")).version);
assert(store.description.length <= 132);
assert.deepEqual(
  store.permissions || [],
  store.host_permissions?.length ? ["identity"] : [],
);
for (const host of store.host_permissions || [])
  assert(
    [
      "https://youtube.googleapis.com/*",
      "https://api.spotify.com/*",
      "https://accounts.spotify.com/*",
    ].includes(host),
  );
assert.equal(
  !!store.oauth2,
  !!store.host_permissions?.includes("https://youtube.googleapis.com/*"),
);
const digest = [];
for (const [name, manifest] of [
  ["songvoy.zip", local],
  ["songvoy-store.zip", store],
]) {
  const zip = await read(name);
  const entries = unzipSync(zip);
  assert.deepEqual(Object.keys(entries).sort(), files);
  if (archiveOnly) {
    const spotifyAccess = /(?:api|accounts)\.spotify\.com|launchWebAuthFlow/;
    for (const file of ["manifest.json", "app.js"])
      assert.doesNotMatch(Buffer.from(entries[file]).toString(), spotifyAccess);
  }
  assert.deepEqual(
    JSON.parse(Buffer.from(entries["manifest.json"]).toString()),
    manifest,
  );
  for (const file of files.filter((f) => f !== "manifest.json"))
    assert(
      Buffer.from(entries[file]).equals(await read("extension/" + file)),
      file,
    );
  digest.push(createHash("sha256").update(zip).digest("hex") + "  " + name);
}
function png(buf, width, height, opaque = false) {
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  assert.equal(buf.readUInt32BE(16), width);
  assert.equal(buf.readUInt32BE(20), height);
  if (opaque) assert.equal(buf[25], 2);
}
for (const size of [16, 32, 48, 128])
  png(await read("extension/icons/" + size + ".png"), size, size);
await mkdir("dist/store", { recursive: true });
for (const image of ["import", "choose", "review", "confirm"])
  png(await read("store/" + image + ".png"), 1280, 800, true);
png(await read("store/promo.png"), 440, 280, true);
await copyFile("extension/icons/128.png", "dist/store/icon.png");
await copyFile("store/listing.md", "dist/store/listing.md");
for (const file of ["privacy.html", "app.css"])
  await copyFile("dist/extension/" + file, "dist/store/" + file);
await writeFile("dist/SHA256SUMS", digest.join("\n") + "\n");
console.log(
  "Two MV3 archives match the built files. Icons, four screenshots and promo dimensions passed.",
);

// Load the exact upload archive under a different, Chromium-assigned identity.
const temp = await mkdtemp(join(tmpdir(), "songvoy-store-"));
try {
  const dir = join(temp, "extension");
  await mkdir(join(dir, "icons"), { recursive: true });
  const entries = unzipSync(await read("songvoy-store.zip"));
  for (const name of files) await writeFile(join(dir, name), entries[name]);
  const ctx = await chromium.launchPersistentContext(join(temp, "profile"), {
    ...(process.env.CHROMIUM
      ? { executablePath: process.env.CHROMIUM }
      : { channel: "chromium" }),
    headless: true,
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  try {
    const worker =
      ctx.serviceWorkers()[0] ||
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const page = await ctx.newPage();
    const requests = [];
    await page.route(/^https?:/, (route) => {
      requests.push(new URL(route.request().url()).hostname);
      return route.abort();
    });
    await page.goto(worker.url().replace("background.js", "index.html"));
    page.setDefaultTimeout(5000);
    await page.locator("#files").waitFor({ state: "attached" });
    if (archiveOnly) {
      assert.equal(await page.locator('[data-act="spotify"]').count(), 0);
      const song = { artistName: "Sample", trackName: "Sunrise" };
      const archive = zipSync({
        "Spotify Account Data/Playlist1.json": strToU8(
          JSON.stringify({
            playlists: [{ name: "First ferry", items: [{ track: song }] }],
          }),
        ),
        "Spotify Account Data/YourLibrary.json": strToU8(
          JSON.stringify({ tracks: [song] }),
        ),
      });
      await page.locator("#files").setInputFiles({
        name: "spotify.zip",
        mimeType: "application/zip",
        buffer: Buffer.from(archive),
      });
      await page.getByRole("checkbox", { name: /First ferry/ }).waitFor();
      assert(
        await page
          .locator("label.row")
          .filter({ hasText: "First ferry" })
          .locator("input")
          .isChecked(),
      );
      assert(
        !(await page
          .locator("label.row")
          .filter({ hasText: "Liked Songs" })
          .locator("input")
          .isChecked()),
      );
      await page.locator('[data-act="review"]').click();
      await page
        .getByText(store.oauth2 ? "Connect Google" : "Mark done")
        .waitFor();
      await page.locator('[data-act="back"]').click();
      await page.locator('[data-act="back"]').click();
      assert.deepEqual(requests, []);
      console.log(
        "Store ZIP reads playlists and optional likes offline without Spotify Web API access.",
      );
    }
    await page.getByText("Try sample").click({ timeout: 5000 });
    await page.getByText("3 selected").waitFor({ timeout: 5000 });
    await page.goto(worker.url().replace("background.js", "privacy.html"));
    await page
      .getByRole("heading", { name: "Privacy", exact: true })
      .waitFor({ timeout: 5000 });
    console.log(
      "Store ZIP opened in Chromium and loaded the sample and privacy page.",
    );
  } finally {
    await ctx.close();
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
