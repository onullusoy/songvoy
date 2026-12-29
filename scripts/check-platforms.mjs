import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";

export async function checkPlatforms(page, click, capture) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Tracks</key><dict>
<key>7</key><dict><key>Name</key><string>Sea &amp; Sky</string><key>Artist</key><string>Evening</string><key>Location</key><string>file:///private</string></dict>
<key>8</key><dict><key>Name</key><string>News</string><key>Artist</key><string>Station</string><key>Podcast</key><true/></dict>
</dict><key>Playlists</key><array><dict><key>Name</key><string>Morning Drive</string><key>Playlist Items</key>
<array>${[7, 8, 7].map((n) => "<dict><key>Track ID</key><integer>" + n + "</integer></dict>").join("")}</array>
</dict></array></dict></plist>`;
  const input = page.locator("#files");
  const asFile = (name, text) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await input.setInputFiles(
    asFile("Unsafe.xml", '<!DOCTYPE plist [<!ENTITY x "no">]><plist/>'),
  );
  await page
    .getByRole("alert")
    .getByText(/Unsupported XML/)
    .waitFor();
  await input.setInputFiles([
    asFile("Library.xml", xml),
    asFile("Evening.csv", "title,artist\nSunset,Coast"),
  ]);
  await page.getByText("2 selected").waitFor();
  await page.getByText(/1 items? skipped at import/).waitFor();
  await click("export");
  const dialog = page.getByRole("dialog");
  for (const id of ["apple-music", "youtube-music", "deezer", "tidal"]) {
    await dialog.locator("select").selectOption(id);
    assert.equal(
      await dialog.locator("a").getAttribute("href"),
      "https://soundiiz.com/tutorial/import-excel-to-" + id,
    );
  }
  await capture("export");
  const download = async (label) => {
    const event = page.waitForEvent("download");
    await dialog.getByText(label).click();
    const item = await event;
    return {
      name: item.suggestedFilename(),
      mimeType: "application/octet-stream",
      buffer: await readFile(await item.path()),
    };
  };
  const zip = await download("Download ZIP");
  const files = Object.values(unzipSync(zip.buffer)).map((x) => strFromU8(x));
  assert.equal(files.length, 2);
  assert.equal(files[0].match(/Sea & Sky/g)?.length, 2);
  assert.doesNotMatch(files[0], /News|private/);
  await dialog.getByText("Close").click();
  await click("reset");
  await input.setInputFiles(zip);
  await page.getByText("2 selected").waitFor();
  await page.locator('[data-list="1"]').uncheck();
  await click("export");
  const csv = await download("Download CSV");
  assert.deepEqual(
    csv.buffer,
    Buffer.from(Object.values(unzipSync(zip.buffer))[0]),
  );
  await dialog.getByText("Close").click();
  await click("reset");
  await input.setInputFiles(
    asFile("Playlist-videos.csv", "Video ID,Time Added\nabc12345678,2026"),
  );
  await page.getByText(/YouTube entry without track details/).waitFor();
  await click("review");
  assert.equal(
    await page.locator("a.primary").getAttribute("href"),
    "https://music.youtube.com/watch?v=abc12345678",
  );
  await click("reset");
  console.log(
    "Apple XML, CSV, target instructions, selection, ZIP round-trip, downloads and Takeout links passed.",
  );
}
