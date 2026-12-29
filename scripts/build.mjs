import { build } from "esbuild";
import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { zipSync } from "fflate";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const client = process.env.GOOGLE_CHROME_CLIENT_ID;
if (client && !/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(client))
  throw Error("Invalid Chrome client ID");
const dir = "dist/extension/";
await mkdir(dir, { recursive: true });
await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  outfile: dir + "app.js",
  target: "chrome120",
  minify: true,
  legalComments: "inline",
});
for (const file of ["index.html", "app.css", "background.js"])
  await copyFile("extension/" + file, dir + file);
const manifest = {
  manifest_version: 3,
  name: "TuneFerry",
  version: "0.1.0",
  description:
    "Switch platforms. Keep your music. Import your Spotify archive and review YouTube matches before transferring.",
  key: (await readFile("extension/public-key.txt", "utf8")).trim(),
  action: { default_title: "Open TuneFerry" },
  background: { service_worker: "background.js" },
  ...(client
    ? {
        permissions: ["identity"],
        host_permissions: ["https://youtube.googleapis.com/*"],
        oauth2: {
          client_id: client,
          scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        },
      }
    : {}),
  content_security_policy: {
    extension_pages:
      "script-src 'self'; object-src 'none'; connect-src https://youtube.googleapis.com; base-uri 'none'",
  },
};
await writeFile(dir + "manifest.json", JSON.stringify(manifest, null, 2));
const files = [
  "manifest.json",
  "app.js",
  "index.html",
  "app.css",
  "background.js",
];
await writeFile(
  "dist/tuneferry.zip",
  zipSync(
    Object.fromEntries(
      await Promise.all(files.map(async (f) => [f, await readFile(dir + f)])),
    ),
  ),
);
console.log(
  client
    ? "Chrome test build"
    : "Local preview build (Google sign-in disabled)",
);
// The same UI can run without Chrome APIs. This preview supports local import and samples only.
await mkdir("dist/web", { recursive: true });
for (const file of ["app.js", "index.html", "app.css"])
  await copyFile(dir + file, "dist/web/" + file);
