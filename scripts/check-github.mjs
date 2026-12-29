import { checkPlatforms } from "./check-platforms.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";
import { chromium } from "playwright";

import { checkAutomatic } from "./check-automatic.mjs";

const automatic = process.argv.includes("--automatic");
const root = automatic ? "dist/automatic/" : "dist/github/";
const name = automatic ? "songvoy-automatic.zip" : "songvoy-chrome.zip";
const zip = await readFile(root + name);
assert.equal(
  await readFile(root + "SHA256SUMS", "utf8"),
  createHash("sha256").update(zip).digest("hex") + "  " + name + "\n",
);
const files = unzipSync(zip);
assert.deepEqual(
  Object.keys(files).sort(),
  [
    "manifest.json",
    "LICENSE",
    "fflate-license.txt",
    "app.js",
    "app.css",
    "index.html",
    "privacy.html",
    "background.js",
    ...[16, 32, 48, 128].map((n) => "icons/" + n + ".png"),
  ].sort(),
);
const unpack = (file) => Buffer.from(files[file]).toString();
const manifest = JSON.parse(unpack("manifest.json"));
assert.equal(manifest.name, automatic ? "SongVoy · Automatic beta" : "SongVoy");
assert.equal(
  manifest.version,
  JSON.parse(await readFile("package.json")).version,
);
assert.equal(unpack("LICENSE"), await readFile("LICENSE", "utf8"));
if (automatic) {
  assert.equal(manifest.version_name, manifest.version + "-beta.1");
  assert.deepEqual(manifest.permissions, ["identity"]);
  assert.deepEqual(manifest.host_permissions, [
    "https://youtube.googleapis.com/*",
  ]);
  assert.deepEqual(manifest.oauth2.scopes, [
    "https://www.googleapis.com/auth/youtube.force-ssl",
  ]);
  assert(
    /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(
      manifest.oauth2.client_id,
    ),
  );
  assert.deepEqual(Object.keys(manifest.oauth2).sort(), [
    "client_id",
    "scopes",
  ]);
  assert.equal(
    manifest.key,
    (await readFile("extension/public-key.txt", "utf8")).trim(),
  );
  for (const file of ["app.js", "background.js", "manifest.json"])
    assert(
      !/(?:api|accounts)\.spotify\.com|launchWebAuthFlow|client_secret/.test(
        unpack(file),
      ),
    );
} else {
  for (const field of [
    "key",
    "oauth2",
    "permissions",
    "host_permissions",
    "content_scripts",
    "optional_permissions",
    "optional_host_permissions",
  ])
    assert(!(field in manifest), field);
  assert.match(
    manifest.content_security_policy.extension_pages,
    /connect-src 'none';/,
  );
  for (const file of ["app.js", "background.js", "manifest.json"])
    assert.doesNotMatch(
      unpack(file),
      /chrome\.identity|googleusercontent\.com|youtube\.googleapis\.com|(?:api|accounts)\.spotify\.com|fetch\(/,
    );
}
const temp = await mkdtemp(join(tmpdir(), "songvoy-github-"));
try {
  const dir = join(temp, "extension");
  await mkdir(join(dir, "icons"), { recursive: true });
  for (const [file, contents] of Object.entries(files))
    await writeFile(join(dir, file), contents);
  const ctx = await chromium.launchPersistentContext(join(temp, "profile"), {
    ...(process.env.CHROMIUM
      ? { executablePath: process.env.CHROMIUM }
      : { channel: "chromium" }),
    headless: true,
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  try {
    const requests = [],
      errors = [];
    if (!automatic)
      await ctx.route(/^https?:/, async (route) => {
        requests.push(route.request().url());
        await route.fulfill({
          contentType: "text/html",
          body: "<title>Isolated search</title>",
        });
      });
    const worker =
      ctx.serviceWorkers()[0] ||
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (dialog) => dialog.accept());
    page.setDefaultTimeout(5000);
    const click = async (id) => {
      await page.locator('[data-act="' + id + '"]').click();
      await page.locator("[role=status]").waitFor({ state: "hidden" });
    };
    const screen = async (stage) => {
      for (const width of [390, 1280])
        for (const colorScheme of ["light", "dark"]) {
          await page.setViewportSize({ width, height: 844 });
          await page.emulateMedia({ colorScheme });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          await page.screenshot({
            path:
              (automatic ? "artifacts/automatic-" : "artifacts/github-") +
              stage +
              "-" +
              width +
              "-" +
              colorScheme +
              ".png",
            fullPage: true,
          });
        }
    };
    await page.goto(worker.url().replace("background.js", "index.html"));
    await page.locator("#files").waitFor({ state: "attached" });
    await checkPlatforms(page, click, screen);
    if (automatic) {
      await checkAutomatic(page, click, screen);
      assert.deepEqual(errors, []);
    } else {
      await screen("import");
      await click("demo");
      await click("review");
      await page.getByText(/Sample only/).waitFor();
      assert.equal(await page.locator("a.primary").count(), 0);
      await click("reset");

      const song = { artistName: "The Coast & Co.", trackName: "Morning #1" };
      const archive = zipSync({
        "Spotify Account Data/Playlist1.json": strToU8(
          JSON.stringify({
            playlists: [
              {
                name: "Late Summer",
                items: [{ track: song }, { track: song }],
              },
              { name: "Hidden", items: [{ track: song }] },
            ],
          }),
        ),
        "Spotify Account Data/YourLibrary.json": strToU8(
          JSON.stringify({
            tracks: [{ artistName: "July & May", trackName: "The Pier" }],
          }),
        ),
      });
      await page.locator("#files").setInputFiles({
        name: "spotify.zip",
        mimeType: "application/zip",
        buffer: Buffer.from(archive),
      });
      const checkbox = (text) =>
        page.locator("label.row").filter({ hasText: text }).locator("input");
      await checkbox("Hidden").uncheck();
      assert(!(await checkbox("Liked Songs").isChecked()));
      await checkbox("Liked Songs").check();
      await screen("choose");
      await click("inspect");
      const preview = page.getByRole("dialog");
      await preview.getByText("3 of 3").waitFor();
      await preview.getByRole("checkbox").check();
      await preview.getByText("2 of 3").waitFor();
      assert.equal(await preview.locator("li").count(), 2);
      await screen("duplicates");
      await page.keyboard.press("Escape");
      await preview.waitFor({ state: "detached" });
      await click("review");
      await click("back");
      await click("review");
      await page.getByText(/Like the recording/).waitFor();
      await click("guide-done");
      await page.getByText("1 / 2", { exact: true }).waitFor();
      await screen("guide");
      assert.deepEqual(requests, []);
      const next = ctx.waitForEvent("page", { timeout: 5000 });
      await page.locator("a.primary").click();
      const tab = await next;
      await tab.waitForLoadState();
      assert.equal(await tab.title(), "Isolated search");
      assert.deepEqual(requests, [
        "https://music.youtube.com/search?q=The+Coast+%26+Co.+Morning+%231",
      ]);
      assert.equal(await tab.evaluate(() => window.opener), null);
      await tab.close();
      await click("guide-done");
      await page.reload();
      await page.getByText("2 / 2", { exact: true }).waitFor();
      await click("guide-skip");
      await page.getByText("Guide complete.").waitFor();
      await click("undo-mark");
      await page.getByText("2 / 2", { exact: true }).waitFor();
      await click("guide-skip");
      await page.getByText("Guide complete.").waitFor();
      await screen("finish");
      const downloading = page.waitForEvent("download");
      await click("report");
      const download = await downloading;
      const csv = await readFile(await download.path(), "utf8");
      assert.equal(csv.match(/Marked done/g)?.length, 2);
      assert.match(csv, /"Late Summer","2".*"Skipped"/);
      assert.doesNotMatch(csv, /Hidden/);
      await click("revisit");
      await page.getByText("2 / 2", { exact: true }).waitFor();
      await click("guide-done");
      await page.reload();
      await page.getByText("3 marked done · 0 skipped").waitFor();
      await click("reset");
      await page.reload();
      await page.locator("#files").waitFor({ state: "attached" });
      assert.equal(requests.length, 1);
      assert.deepEqual(errors, []);
      console.log(
        "GitHub ZIP passed: permissions, offline sample, import, opt-in, isolated search, duplicate order, resume, undo, skipped tracks, CSV, reset and layouts.",
      );
    }
  } finally {
    await ctx.close();
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
