import { chromium } from "playwright";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const dir = resolve("dist/extension");
const profile = await mkdtemp(join(tmpdir(), "tuneferry-"));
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
  const click = (id) => page.locator('[data-act="' + id + '"]').click();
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
      await page.locator('[data-list="3"]').check();
      await click("review");
      await page.getByText("12 matched").waitFor();
      await page.locator("select").first().selectOption("");
      await page.getByText("11 matched").waitFor();
      await screen(label + "-review");
      await click("confirm");
      assert(await page.locator('[data-act="transfer"]').isDisabled());
      await page.locator("#confirm").check();
      await click("transfer");
      await page.getByText("Sample complete.").waitFor();
      await screen(label + "-finish");
      await click("clear");
    }
  await page
    .locator("#files")
    .setInputFiles({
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
  await page.getByText("Connect Google").waitFor();
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  await page.reload();
  await page.getByText("Connect Google").waitFor();
  await click("back");
  await page.getByText("<b>Test</b>").waitFor();
  await click("review");
  await page.getByText("Connect Google").waitFor();
  if (await page.locator('[data-act="connect"]').isEnabled()) {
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
        playlists: { id: "private-list" },
        playlistItems: { id: "item" },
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
  await page.getByText("Try a sample").click();
  await page.getByText("Review matches").click();
  await page.getByText("12 matched").or(page.getByText("9 matched")).waitFor();
  assert.equal(await page.locator('[data-act="connect"]').count(), 0);
  console.log("Standalone local preview passed.");
} finally {
  await browser.close();
}
