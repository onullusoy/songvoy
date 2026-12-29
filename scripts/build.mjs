import { build } from "esbuild";
import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";

const fixture = process.argv.includes("--fixture");
const github = process.argv.includes("--github");
const automatic = process.argv.includes("--automatic");
if ([github, automatic, fixture].filter(Boolean).length > 1)
  throw Error("Select a single build target");
if (!github && !fixture && existsSync(".env.local"))
  process.loadEnvFile(".env.local");
const client = fixture
  ? "123-fixture.apps.googleusercontent.com"
  : github
    ? undefined
    : process.env.GOOGLE_CHROME_CLIENT_ID;
if (automatic && !client)
  throw Error("Automatic preview needs a registered Google Chrome client ID");
const spotify = fixture
  ? "a".repeat(32)
  : github || automatic
    ? ""
    : process.env.SPOTIFY_CLIENT_ID || "";
if (client && !/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(client))
  throw Error("Invalid Chrome client ID");
if (spotify && !/^[a-f0-9]{32}$/i.test(spotify))
  throw Error("Invalid Spotify client ID");
const root = fixture
  ? "artifacts/fixture/"
  : github
    ? "dist/github/"
    : automatic
      ? "dist/automatic/"
      : "dist/";
const dir = root + "extension/";
await mkdir(dir + "icons", { recursive: true });
const key = (await readFile("extension/public-key.txt", "utf8")).trim();
const id = createHash("sha256")
  .update(Buffer.from(key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
if (id !== "bbblfhbmiagjhifglgckddiejejbkoge")
  throw Error("Unexpected development extension ID");
const compile = (outfile, publicId, google = false) =>
  build({
    entryPoints: ["src/app.ts"],
    bundle: true,
    outfile,
    target: "chrome120",
    define: {
      WEB_GUIDE: "false",
      GOOGLE_WEB_CLIENT_ID: '""',
      APPLE_ENABLED: "false",
      GUIDE_ONLY: JSON.stringify(github),
      AUTOMATIC_PREVIEW: JSON.stringify(automatic),
      GOOGLE_ENABLED: JSON.stringify(google),
      SPOTIFY_CLIENT_ID: JSON.stringify(publicId),
    },
    minify: true,
    legalComments: "inline",
  });
await compile(dir + "app.js", spotify, !!client);
const icons = Object.fromEntries(
  [16, 32, 48, 128].map((n) => [n, "icons/" + n + ".png"]),
);
const pages = ["index.html", "app.css", "privacy.html"];
const assets = [...pages, "background.js", ...Object.values(icons)];
for (const file of assets) {
  if (file === "app.css") {
    const styles = await Promise.all(
      ["app.css", "review.css"].map((name) =>
        readFile("extension/" + name, "utf8"),
      ),
    );
    await writeFile(dir + file, styles.join("\n"));
  } else await copyFile("extension/" + file, dir + file);
}
await copyFile("node_modules/fflate/LICENSE", dir + "fflate-license.txt");
const hosts = [
  ...(client ? ["https://youtube.googleapis.com"] : []),
  ...(spotify
    ? ["https://api.spotify.com", "https://accounts.spotify.com"]
    : []),
];
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const manifest = {
  manifest_version: 3,
  minimum_chrome_version: "120",
  name: automatic ? "SongVoy · Automatic beta" : "SongVoy",
  ...(automatic ? { version_name: version + "-beta.1" } : {}),
  version,
  description: !client
    ? "Import and export playlists locally. Follow a song-by-song guide to rebuild them in YouTube Music."
    : "Export playlists or rebuild them privately on YouTube. Review matches and choose whether to transfer likes.",
  icons,
  action: { default_title: "Open SongVoy", default_icon: icons },
  background: { service_worker: "background.js" },
  ...(hosts.length
    ? {
        permissions: ["identity"],
        host_permissions: hosts.map((h) => h + "/*"),
      }
    : {}),
  ...(client
    ? {
        oauth2: {
          client_id: client,
          scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        },
      }
    : {}),
  content_security_policy: {
    extension_pages:
      "default-src 'self'; script-src 'self'; object-src 'none'; connect-src " +
      (hosts.join(" ") || "'none'") +
      "; base-uri 'none'; frame-ancestors 'none'",
  },
};
await writeFile(
  dir + "manifest.json",
  JSON.stringify(github ? manifest : { ...manifest, key }, null, 2),
);
if (github || automatic) {
  await copyFile("LICENSE", dir + "LICENSE");
  assets.push("LICENSE");
}
if (!fixture) {
  const files = Object.fromEntries(
    await Promise.all(
      [...assets, "app.js", "fflate-license.txt"].map(async (f) => [
        f,
        await readFile(dir + f),
      ]),
    ),
  );
  const pack = async (name, meta) =>
    writeFile(
      root + name,
      zipSync(
        {
          ...files,
          "manifest.json": Buffer.from(JSON.stringify(meta, null, 2)),
        },
        { mtime: new Date(2020, 0, 1) },
      ),
    );
  if (github || automatic) {
    const name = automatic ? "songvoy-automatic.zip" : "songvoy-chrome.zip";
    await pack(name, automatic ? { ...manifest, key } : manifest);
    const digest = createHash("sha256")
      .update(await readFile(root + name))
      .digest("hex");
    await writeFile(root + "SHA256SUMS", digest + "  " + name + "\n");
    console.log(
      (automatic ? "Automatic beta · " : "Manual guide · ") + root + name,
    );
  } else {
    await pack("songvoy.zip", { ...manifest, key });
    await pack("songvoy-store.zip", manifest);
    await mkdir(root + "web/icons", { recursive: true });
    await compile(root + "web/app.js", "");
    for (const file of [...pages, "icons/32.png", "fflate-license.txt"])
      await copyFile(dir + file, root + "web/" + file);
  }
}
if (!github && !automatic)
  console.log(
    fixture
      ? "Isolated fixture build"
      : "Google " +
          (client ? "enabled" : "disabled") +
          " · Spotify " +
          (spotify ? "enabled" : "disabled") +
          " · development ID " +
          id,
  );
