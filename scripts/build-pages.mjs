import { build } from "esbuild";
import { copyFile, mkdir, writeFile } from "node:fs/promises";

const out = "dist/pages/";
await mkdir(out, { recursive: true });
// The public site never loads local OAuth configuration or the extension manifest.
await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  outfile: out + "app.js",
  minify: true,
  target: ["chrome120", "safari17", "firefox121"],
  define: {
    WEB_GUIDE: "true",
    GUIDE_ONLY: "true",
    AUTOMATIC_PREVIEW: "false",
    GOOGLE_ENABLED: "false",
    SPOTIFY_CLIENT_ID: '""',
  },
});
for (const [source, name] of [
  ["web/index.html", "index.html"],
  ["web/privacy.html", "privacy.html"],
  ["extension/app.css", "app.css"],
  ["extension/icons/128.png", "icon.png"],
  ["node_modules/fflate/LICENSE", "fflate-license.txt"],
  ["LICENSE", "LICENSE"],
])
  await copyFile(source, out + name);
await writeFile(out + ".nojekyll", "");
