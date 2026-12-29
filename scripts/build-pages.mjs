import { build } from "esbuild";
import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile, readFile } from "node:fs/promises";

const fixture = process.argv.includes("--fixture");
const out = fixture ? "artifacts/web-fixture/" : "dist/pages/";
if (!fixture && existsSync(".env.local")) process.loadEnvFile(".env.local");
const client = fixture
  ? "123-fixture.apps.googleusercontent.com"
  : process.env.GOOGLE_WEB_CLIENT_ID || "";
if (
  client &&
  (!/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(client) ||
    client === process.env.GOOGLE_CHROME_CLIENT_ID)
)
  throw Error("Set a dedicated Google web client ID.");
if (process.env.REQUIRE_WEB_CLIENT && !client)
  throw Error("Missing registered web client.");
// Apple requires a separate signing service. Public Pages never enables it.
const apple = fixture;

await mkdir(out, { recursive: true });
// Only the public web client ID is embedded in the site.
await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  outfile: out + "app.js",
  minify: true,
  target: ["chrome120", "safari17", "firefox121"],
  define: {
    WEB_GUIDE: "true",
    GUIDE_ONLY: "true",
    GOOGLE_WEB_CLIENT_ID: JSON.stringify(client),
    APPLE_ENABLED: JSON.stringify(apple),
    AUTOMATIC_PREVIEW: "false",
    GOOGLE_ENABLED: JSON.stringify(!!client),
    SPOTIFY_CLIENT_ID: '""',
  },
});
for (const [source, name] of [
  ["web/privacy.html", "privacy.html"],
  ["extension/icons/128.png", "icon.png"],
  ["node_modules/fflate/LICENSE", "fflate-license.txt"],
  ["LICENSE", "LICENSE"],
])
  await copyFile(source, out + name);
await writeFile(out + ".nojekyll", "");

let html = await readFile("web/index.html", "utf8");
const google = "https://accounts.google.com";
const js = [
  client && google + "/gsi/client",
  apple && "https://js-cdn.music.apple.com",
].filter(Boolean);
const connect = [
  client && google + "/gsi/",
  client && "https://youtube.googleapis.com",
  apple && "'self' https://api.music.apple.com",
].filter(Boolean);
const frames = [
  client && google,
  apple && "https://appleid.apple.com https://music.apple.com",
].filter(Boolean);
if (js.length)
  html = html
    .replace("script-src 'self'", "script-src 'self' " + js.join(" "))
    .replace(
      "connect-src 'none'",
      "frame-src " + frames.join(" ") + "; connect-src " + connect.join(" "),
    )
    // GIS injects a small fixed stylesheet. Allow this style only.
    .replace(
      "style-src 'self'",
      "style-src 'self' " +
        google +
        "/gsi/style 'sha256-88QphsXJQwxKP9xXR175ZSMzpaq6Swzj9u3QQ+G2Wig='",
    );
await writeFile(out + "index.html", html);
await writeFile(
  out + "app.css",
  (
    await Promise.all(
      ["extension/app.css", "extension/review.css"].map((path) =>
        readFile(path, "utf8"),
      ),
    )
  ).join("\n"),
);
