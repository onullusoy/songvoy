import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const dir = resolve("dist/extension");
const profile = await mkdtemp(join(tmpdir(), "songvoy-"));
const ctx = await chromium.launchPersistentContext(profile, {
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
  const base = worker.url().replace("background.js", "");
  assert.equal(base, "chrome-extension://bbblfhbmiagjhifglgckddiejejbkoge/");
  await mkdir("artifacts", { recursive: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(5000);
  const click = async (id) => {
    await page.locator('[data-act="' + id + '"]').click();
    await page.locator("[role=status]").waitFor({ state: "hidden" });
  };
  const screen = async (name) => {
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await page.screenshot({
      path: "artifacts/" + name + ".png",
      fullPage: true,
    });
  };
  await page.goto(base + "index.html");
  const second = await ctx.newPage();
  await page.locator("#files").waitFor({ state: "attached" });
  await second.goto(base + "index.html");
  await second.getByText(/already open/).waitFor({ timeout: 5000 });
  await second.close();
  // Seed the same store as the previous build. Reopen, save and expire a synthetic job.
  const legacy = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("tuneferry");
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("session", "readwrite");
    tx.objectStore("session").put(
      {
        time: Date.now(),
        value: {
          step: 2,
          demo: false,
          chosen: [0],
          job: {
            source: [
              {
                name: "Legacy session",
                liked: false,
                tracks: [{ title: "Song", artist: "Artist" }],
                skipped: 0,
              },
            ],
            matches: {},
            targets: {},
            cursors: {},
          },
        },
      },
      "current",
    );
    return new Promise((resolve) => {
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
    });
  });
  assert(legacy);
  await page.reload();
  await page.getByText("Legacy session").waitFor();
  await click("review");
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  const encrypted = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("tuneferry");
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("session", "readwrite");
    const store = tx.objectStore("session");
    const row = await new Promise((resolve) => {
      const r = store.get("current");
      r.onsuccess = () => resolve(r.result);
    });
    store.put({ ...row, time: Date.now() - 29 * 86400000 }, "current");
    return new Promise((resolve) => {
      tx.oncomplete = () => {
        db.close();
        resolve(
          !row.value && !row.key.extractable && row.data instanceof ArrayBuffer,
        );
      };
    });
  });
  assert(encrypted);
  await page.reload();
  await page.locator("#files").waitFor({ state: "attached" });
  console.log(
    "Legacy checkpoint, encrypted save, expiry and second-tab lock passed.",
  );
  for (const width of [390, 1280])
    for (const colorScheme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      const label = width + "-" + colorScheme;
      await page.locator("#files").waitFor({ state: "attached" });
      await screen(label + "-import");
      await click("demo");
      await page.getByText("3 selected").waitFor();
      await screen(label + "-choose");
      await page.locator("#library-order").selectOption("name");
      assert.equal(
        await page.locator(".playlist input").first().getAttribute("data-list"),
        "2",
      );
      await page.keyboard.press("/");
      assert(
        await page
          .locator("#library-query")
          .evaluate((el) => el === document.activeElement),
      );
      await page.keyboard.type("cedar");
      assert.equal(await page.locator(".playlist").count(), 1);
      await click("all");
      assert(!(await page.locator('[data-list="1"]').isChecked()));
      await click("all");
      await page.locator("#library-query").fill("Not in the library");
      await click("clear-filter");
      await page.getByText("3 selected").waitFor();
      await click("inspect");
      const modal = page.getByRole("dialog");
      await modal.getByText("9 of 9").waitFor();
      await modal.getByRole("searchbox").fill("tiny cabin");
      await modal.getByText("No tracks found.").waitFor();
      await modal.getByRole("searchbox").fill("cedar");
      await modal.getByText("3 of 9").waitFor();
      await screen(label + "-inspect");
      await modal.getByRole("button", { name: "Close" }).click();
      await modal.waitFor({ state: "detached" });
      const likes = page.locator("label.liked input");
      const fourth = page.locator('[data-list="3"]');
      await click("list");
      assert(
        await page
          .getByRole("button", { name: "List view", pressed: true })
          .isVisible(),
      );
      assert(!(await fourth.isChecked()));
      await fourth.focus();
      await page.keyboard.press("Space");
      await page.getByText("4 selected").waitFor();
      await screen(label + "-list");
      await click("gallery");
      assert(await fourth.isChecked());
      assert(!(await likes.isChecked()));
      await click("all");
      assert(await page.locator('[data-act="review"]').isDisabled());
      await click("all");
      assert(!(await likes.isChecked()));
      await likes.check();
      await click("all");
      assert(await likes.isChecked());
      await click("all");
      await fourth.uncheck();
      await click("review");
      await page.getByText("12 matched").waitFor();
      await page.locator("[data-match]").first().selectOption("");
      await page.getByText("11 matched").waitFor();
      await page.locator("#review-status").selectOption("skipped");
      assert.equal(await page.locator("[data-match]").count(), 1);
      await page.locator("#review-status").evaluate((el) => el.blur());
      await page.keyboard.press("Control+z");
      await page.locator('[data-act="redo-choice"]:enabled').waitFor();
      assert.equal(await page.locator("[data-match]").count(), 0);
      await page.keyboard.press("Control+Shift+z");
      await page.locator('[data-act="undo-choice"]:enabled').waitFor();
      await page.locator("#review-query").pressSequentially("pearl");
      assert.equal(
        await page.locator("[data-match]").first().getAttribute("data-match"),
        "0",
      );
      await screen(label + "-review");
      await page.locator("#review-query").fill("");
      await page.locator("#review-status").selectOption("");
      await click("next");
      assert.equal(
        await page.locator("[data-match]").first().getAttribute("data-match"),
        "10",
      );
      await click("prev");
      await click("confirm");
      assert(await page.locator('[data-act="transfer"]').isDisabled());
      await page.locator("#confirm").check();
      await click("transfer");
      await page.getByText("Sample complete.").waitFor();
      await screen(label + "-finish");
      await click("clear");
    }
  await page.locator("#files").setInputFiles({
    name: "Playlist1.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        playlists: [
          {
            name: "<b>Test</b>",
            items: [{ track: { artistName: "Sample", trackName: "Song" } }],
          },
        ],
      }),
    ),
  });
  await page.getByText("<b>Test</b>").waitFor();
  await click("review");
  await page.locator('[data-act="connect"], [data-act="guide-done"]').waitFor();
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  await page.reload();
  await page.locator('[data-act="connect"], [data-act="guide-done"]').waitFor();
  await click("back");
  await page.getByText("<b>Test</b>").waitFor();
  await click("review");
  await page.locator('[data-act="connect"], [data-act="guide-done"]').waitFor();
  if (await page.locator('[data-act="connect"]').count()) {
    // All identity and HTTP calls below run against in-memory fixtures.
    const writes = [];
    await page.route("https://youtube.googleapis.com/**", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname.split("/v3/")[1];
      if (req.method() === "POST") writes.push(path);
      const responses = {
        channels: {
          items: [{ id: "sample-channel", snippet: { title: "Test channel" } }],
        },
        search: {
          items: [
            {
              id: { videoId: "video-id" },
              snippet: { title: "Song", channelTitle: "Sample - Topic" },
            },
          ],
        },
        playlists:
          req.method() === "POST"
            ? { id: "private-list" }
            : {
                items: [
                  {
                    id: "private-list",
                    snippet: {
                      channelId: "sample-channel",
                      title: "<b>Test</b>",
                    },
                    status: { privacyStatus: "private" },
                  },
                ],
              },
        playlistItems:
          req.method() === "POST"
            ? { id: "item" }
            : {
                items: [
                  {
                    snippet: {
                      position: 0,
                      resourceId: { videoId: "video-id" },
                    },
                  },
                ],
              },
      };
      assert(path in responses);
      await route.fulfill({ json: responses[path] });
    });
    await page.evaluate(() => {
      chrome.identity.getAuthToken = async () => ({ token: "synthetic" });
    });
    await click("connect");
    await click("search");
    await page.getByText("1 matched").waitFor();
    await click("confirm");
    assert.deepEqual(writes, []);
    await page.locator("#confirm").check();
    await click("transfer");
    await page.getByText("Transfer complete.").waitFor();
    assert.deepEqual(writes, ["playlists", "playlistItems"]);
    console.log(
      "Mocked OAuth, search, explicit consent and YouTube writes passed.",
    );
  }
  await click("reset");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await mkdir("dist/store", { recursive: true });
  for (const [step, action] of [
    ["import", null],
    ["choose", "demo"],
    ["review", "review"],
    ["confirm", "confirm"],
  ]) {
    if (action) await click(action);
    await page.locator("[role=status]").waitFor({ state: "hidden" });
    if (step === "choose") {
      await page.locator('[data-list="1"]').uncheck();
      await page.locator('[data-list="2"]').uncheck();
    } else if (step === "review") {
      await page.locator("[data-match]").first().selectOption("");
      await page.locator("#review-status").selectOption("missing");
    } else if (step === "confirm") await page.locator("#confirm").check();
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    assert(
      await page.evaluate(
        () =>
          document.querySelector("footer").getBoundingClientRect().bottom <=
          innerHeight,
      ),
      step + " is cropped",
    );
    await page.screenshot({ path: "dist/store/" + step + ".png" });
  }
  await click("reset");
  await page.locator("#files").waitFor({ state: "attached" });
  assert.deepEqual(errors, []);
  console.log(
    "Extension loaded, layouts, local sample, import, persistence and reset passed.",
  );
} finally {
  await ctx.close();
  await rm(profile, { recursive: true, force: true });
}
const browser = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(new URL("../dist/web/index.html", import.meta.url).href);
  await page.locator("#files").setInputFiles({
    name: "YourLibrary.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ tracks: [{ artist: "Sample", track: "Song" }] }),
    ),
  });
  await page.getByText("Liked Songs", { exact: false }).first().waitFor();
  assert(!(await page.locator("[data-list]").isChecked()));
  await page.locator('[data-act="back"]').click();
  const batch = Array.from({ length: 50 }, (_, i) => ({
    name: "List " + i,
    items: [
      {
        track: {
          artistName: i === 49 ? "İnce Işık" : "Sample",
          trackName: "Track " + i,
        },
      },
    ],
  }));
  await page
    .locator("#files")
    .setInputFiles({
      name: "Playlist1.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ playlists: batch })),
    });
  await page.getByText("50 selected").waitFor();
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".playlist").count(), 24);
  await page.locator('[data-act="library-next"]').click();
  assert.equal(
    await page.locator(".playlist input").first().getAttribute("data-list"),
    "24",
  );
  await page.locator("#library-query").fill("ince isik");
  await page.locator('[data-act="only-results"]').click();
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  await page.reload();
  await page.getByText("1 selected", { exact: true }).waitFor();
  await page.locator("#library-order").selectOption("selected");
  assert.equal(
    await page.locator(".playlist input").getAttribute("data-list"),
    "49",
  );
  await page.locator('[data-act="back"]').click();
  await page.getByText("Try sample").click();
  await page.getByText("Review matches").click();
  await page.getByText("12 matched").or(page.getByText("9 matched")).waitFor();
  assert.equal(await page.locator('[data-act="connect"]').count(), 0);
  await page.setViewportSize({ width: 440, height: 280 });
  await page.goto(new URL("../store/promo.html", import.meta.url).href);
  await page.screenshot({ path: "dist/store/promo.png" });
  console.log("Standalone local preview passed.");
} finally {
  await browser.close();
}

// Exercise both OAuth providers in a separate build, without any real client IDs.
execFileSync(process.execPath, ["scripts/build.mjs", "--fixture"]);
const fixtureDir = resolve("artifacts/fixture/extension");
const sandbox = await mkdtemp(join(tmpdir(), "songvoy-mock-"));
const session = await chromium.launchPersistentContext(sandbox, {
  ...(process.env.CHROMIUM
    ? { executablePath: process.env.CHROMIUM }
    : { channel: "chromium" }),
  headless: true,
  args: [
    "--disable-extensions-except=" + fixtureDir,
    "--load-extension=" + fixtureDir,
  ],
});
try {
  const worker =
    session.serviceWorkers()[0] ||
    (await session.waitForEvent("serviceworker", { timeout: 10000 }));
  const page = await session.newPage();
  page.setDefaultTimeout(5000);
  page.on("dialog", (d) => d.accept());
  const errors = [],
    writes = [],
    queries = [],
    reads = [],
    targets = new Map();
  page.on("pageerror", (e) => errors.push(e.message));
  let blocked = true;
  const click = async (id) => {
    await page.locator('[data-act="' + id + '"]').click();
    await page.locator('[role="status"]').waitFor({ state: "hidden" });
  };
  await page.route(/^https?:/, async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const respond = (json, status = 200) => route.fulfill({ json, status });
    if (url.hostname === "accounts.spotify.com" && path === "/api/token") {
      const body = new URLSearchParams(req.postData());
      assert.equal(
        body.get("redirect_uri"),
        "https://bbblfhbmiagjhifglgckddiejejbkoge.chromiumapp.org/spotify",
      );
      assert(body.has("code_verifier"));
      return respond({ access_token: "fixture-only" });
    }
    if (url.hostname === "api.spotify.com") {
      reads.push(path);
      if (path === "/v1/me")
        return respond({
          account_id: "fixture",
          id: "owner",
          display_name: "Test account",
        });
      if (path === "/v1/me/playlists")
        return respond({
          next: null,
          items: ["a", "b", "other"].map((id) => ({
            id,
            name: "Deniz",
            owner: { id: id === "other" ? "other" : "owner" },
            items: { total: 2 },
          })),
        });
      const songs =
        path === "/v1/playlists/a/items"
          ? ["One", "One"]
          : path === "/v1/playlists/b/items"
            ? ["Two", "Three"]
            : null;
      assert(songs, "Unexpected source read");
      return respond({
        next: null,
        items: songs.map((name) => ({
          item: {
            type: "track",
            name,
            id: name,
            artists: [{ name: "Artist" }],
          },
        })),
      });
    }
    assert.equal(url.hostname, "youtube.googleapis.com");
    const op = path.split("/v3/")[1];
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      writes.push(op);
      if (op === "playlists") {
        assert.equal(body.status.privacyStatus, "private");
        const id = "dest" + targets.size;
        targets.set(id, []);
        return respond({ id });
      }
      assert.equal(op, "playlistItems");
      targets
        .get(body.snippet.playlistId)
        .push(body.snippet.resourceId.videoId);
      return respond({ id: "item" });
    }
    if (op === "channels")
      return respond({
        items: [{ id: "channel", snippet: { title: "Mock channel" } }],
      });
    if (op === "search") {
      const title = url.searchParams.get("q").split(" ")[1];
      queries.push(title);
      if (title === "Three" && blocked)
        return respond(
          { error: { errors: [{ reason: "quotaExceeded" }] } },
          403,
        );
      return respond({
        items: [
          {
            id: { videoId: title },
            snippet: { title, channelTitle: "Artist - Topic" },
          },
        ],
      });
    }
    if (op === "playlists")
      return respond({
        items: [
          {
            id: url.searchParams.get("id"),
            snippet: { channelId: "channel", title: "Deniz" },
            status: { privacyStatus: "private" },
          },
        ],
      });
    assert.equal(op, "playlistItems");
    return respond({
      items: targets
        .get(url.searchParams.get("playlistId"))
        .map((videoId, position) => ({
          snippet: { position, resourceId: { videoId } },
        })),
    });
  });
  const mock = async () =>
    page.evaluate(() => {
      chrome.identity.getAuthToken = async () => ({ token: "fixture" });
      chrome.identity.clearAllCachedAuthTokens = async () => {};
      chrome.identity.launchWebAuthFlow = async ({ url }) => {
        const q = new URL(url).searchParams;
        return q.get("redirect_uri") + "?code=demo&state=" + q.get("state");
      };
    });
  await page.goto(worker.url().replace("background.js", "index.html"));
  await page.evaluate(() => {
    chrome.identity.launchWebAuthFlow = async () => undefined;
  });
  await click("spotify");
  await page.getByText(/sign-in closed/).waitFor();
  await mock();
  for (const width of [360, 1280])
    for (const colorScheme of ["dark", "light"]) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      await page.reload();
      await page.getByText("Connect Spotify").waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.screenshot({
        path: "artifacts/" + width + "-" + colorScheme + "-spotify.png",
        fullPage: true,
      });
    }
  await mock();
  await click("spotify");
  await page.getByText("Test account").waitFor();
  assert.equal(await page.locator("[data-list]").count(), 3);
  assert(!(await page.locator('[data-list="2"]').isChecked()));
  await click("review");
  assert.deepEqual(reads, [
    "/v1/me",
    "/v1/me/playlists",
    "/v1/playlists/a/items",
    "/v1/playlists/b/items",
  ]);
  await click("connect");
  await click("search");
  await page.getByText(/YouTube limit reached/).waitFor();
  await page.reload();
  await mock();
  await page.getByText(/YouTube limit reached/).waitFor();
  await click("confirm");
  assert.deepEqual(writes, []);
  assert(await page.locator('[data-act="transfer"]').isDisabled());
  await page.locator("#confirm").check();
  await click("transfer");
  await page.getByText("Batch complete.").waitFor();
  assert.deepEqual([...targets.values()], [["One", "One"]]);
  await click("more");
  await click("back");
  assert(await page.locator('[data-list="0"]').isDisabled());
  assert(!(await page.locator('[data-list="2"]').isChecked()));
  await click("review");
  blocked = false;
  await click("search");
  await click("confirm");
  assert(await page.locator('[data-act="transfer"]').isDisabled());
  await page.locator("#confirm").check();
  await click("transfer");
  await page.getByText("Transfer complete.").waitFor();
  assert.deepEqual(
    [...targets.values()],
    [
      ["One", "One"],
      ["Two", "Three"],
    ],
  );
  assert.deepEqual(queries, ["One", "Two", "Three", "Three"]);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("report"),
  ]);
  assert.equal(file.suggestedFilename(), "songvoy-report.csv");
  await click("reset");
  await page.reload();
  await page.getByText("Connect Spotify").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Simulated Spotify PKCE, cancellation, quota pause, reload, two approved batches, order and CSV passed.",
  );
} finally {
  await session.close();
  await rm(sandbox, { recursive: true, force: true });
}
