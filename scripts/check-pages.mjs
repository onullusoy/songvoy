import { checkAutomatic } from "./check-automatic.mjs";
import { checkPlatforms } from "./check-platforms.mjs";
import { chromium } from "playwright";
import { mkdir, readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";

const base = "https://onullusoy.github.io/songvoy/";
const live = process.argv.includes("--live");
const dir = "dist/pages/";
const assets = [
  ".nojekyll",
  "LICENSE",
  "app.css",
  "app.js",
  "fflate-license.txt",
  "icon.png",
  "index.html",
  "privacy.html",
];
assert.deepEqual((await readdir(dir)).sort(), assets.sort());
const bundle = await readFile(dir + "app.js", "utf8");
const configured = bundle.includes("apps.googleusercontent.com");
assert.doesNotMatch(
  bundle,
  /chrome\.identity|(?:api|accounts)\.spotify\.com|client_secret|api\.music\.apple\.com|js-cdn\.music\.apple\.com/,
);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
await mkdir("artifacts", { recursive: true });
try {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const unexpected = [],
    errors = [];
  await ctx.route("**/*", (route) => {
    const url = route.request().url();
    const file = url.slice(base.length) || "index.html";
    if (
      !url.startsWith(base) ||
      !assets.includes(file) ||
      route.request().method() !== "GET"
    ) {
      unexpected.push(new URL(url).origin);
      return route.abort();
    }
    return live ? route.continue() : route.fulfill({ path: dir + file });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("dialog", (dialog) => dialog.accept());
  const click = async (id) => {
    await page.locator('[data-act="' + id + '"]').click();
    await page.locator("[role=status]").waitFor({ state: "hidden" });
  };
  const capture = async (name) => {
    if (live) return;
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const colorScheme of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.screenshot({
          path: `artifacts/pages-${name}-${width}-${colorScheme}.png`,
          fullPage: true,
        });
      }
    }
  };
  const response = await page.goto(base);
  assert.equal(response.status(), 200);
  await page
    .getByText(configured ? "Web beta" : "Web guide", { exact: true })
    .waitFor();
  await capture("start");
  await checkPlatforms(page, click, capture);
  await click("demo");
  await click("review");
  await page.getByText(/Sample only/).waitFor();
  await click("reset");
  const items = ["Sundown", "Over the Bay"].map((trackName) => ({
    track: { trackName, artistName: "Pearl Current" },
  }));
  const zip = zipSync({
    "Spotify Account Data/Playlist1.json": strToU8(
      JSON.stringify({
        playlists: [
          { name: "Pacific Drive", items },
          { name: "Sunday Vinyl", items },
        ],
      }),
    ),
  });
  await page.locator("#files").setInputFiles({
    name: "spotify.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await page.getByText("2 selected").waitFor();
  await page.locator("[role=status]").waitFor({ state: "hidden" });
  await page.locator('[data-list="1"]').uncheck();
  await capture("selection");
  await click("inspect");
  await page.getByRole("dialog").getByText("2 of 2").waitFor();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await click(configured ? "guide" : "review");
  assert.equal(
    await page.locator("a.primary").getAttribute("href"),
    "https://music.youtube.com/search?q=Pearl+Current+Sundown",
  );
  await capture("guide");
  await click("guide-done");
  await page.reload();
  await page.getByText("Over the Bay", { exact: true }).waitFor();
  await click("guide-skip");
  await page.getByText("Guide complete.").waitFor();
  await click("reset");
  await page.reload();
  await page.locator("#files").waitFor({ state: "attached" });
  assert.deepEqual(unexpected, []);
  assert.equal(
    await page.locator('[data-act="read-apple"],#destination').count(),
    0,
  );
  if (configured) {
    await checkAutomatic(page, click, capture, true);
    await click("clear");
    await page.getByText("Import from account").click();
    await click("read-youtube");
    await page.getByText("0 selected").waitFor();
    await page.locator("[data-list]").first().check();
    await click("review");
    await click("connect");
    await click("search");
    await page.getByText("1 matched").waitFor();
    await click("reset");
  }
  await page.goto(base + "privacy.html");
  await page.getByRole("heading", { name: "Privacy", exact: true }).waitFor();
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log(
    (live ? "Live" : "Staged") +
      " Pages guide passed: sample, ZIP, selection, preview, search link, resume, finish, clear and privacy. Account requests intercepted. No external writes.",
  );
} finally {
  await browser.close();
}
