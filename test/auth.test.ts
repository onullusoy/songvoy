import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { authorizeSpotify } from "../src/spotify-auth.ts";

const callback = "https://example.chromiumapp.org/spotify";
function browser(reply: (url: URL) => string | undefined) {
  return {
    getRedirectURL: (path: string) => {
      assert.equal(path, "spotify");
      return callback;
    },
    launchWebAuthFlow: async ({
      url,
      interactive,
    }: {
      url: string;
      interactive: boolean;
    }) => {
      assert(interactive);
      return reply(new URL(url));
    },
  } as unknown as Parameters<typeof authorizeSpotify>[2];
}
test("a fresh PKCE grant binds each callback and never sends a secret", async (t) => {
  const states = new Set<string>();
  let challenge = "";
  const identity = browser((url) => {
    assert.equal(
      url.origin + url.pathname,
      "https://accounts.spotify.com/authorize",
    );
    const q = url.searchParams;
    assert.equal(q.get("redirect_uri"), callback);
    assert.equal(
      q.get("scope"),
      "playlist-read-private playlist-read-collaborative user-library-read",
    );
    assert.equal(q.get("code_challenge_method"), "S256");
    challenge = q.get("code_challenge")!;
    states.add(q.get("state")!);
    return callback + "?state=" + q.get("state") + "&code=test";
  });
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(url, "https://accounts.spotify.com/api/token");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    const body = opts.body as URLSearchParams;
    assert(!body.has("client_secret"));
    assert.equal(body.get("redirect_uri"), callback);
    assert.equal(
      createHash("sha256")
        .update(body.get("code_verifier")!)
        .digest("base64url"),
      challenge,
    );
    return Response.json({ access_token: "test" });
  });
  for (let i = 0; i < 2; i++)
    assert.equal(
      await authorizeSpotify("client", new AbortController().signal, identity),
      "test",
    );
  assert.equal(states.size, 2);
});
test("cancellation, stale state, wrong callback and ambiguous codes never redeem a grant", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  for (const transform of [
    () => undefined,
    () => "?state=old&code=x",
    (s: string) => "/extra?state=" + s + "&code=x",
    (s: string) => "?state=" + s + "&state=" + s + "&code=x",
    (s: string) => "?state=" + s + "&code=x&code=y",
    (s: string) => "?state=" + s + "&error=access_denied",
    (s: string) => "?state=" + s + "&code=x#fragment",
    (s: string) =>
      "https://other.chromiumapp.org/spotify?state=" + s + "&code=x",
  ]) {
    const identity = browser((url) => {
      const tail = transform(url.searchParams.get("state")!);
      return tail && (tail.startsWith("https:") ? tail : callback + tail);
    });
    await assert.rejects(
      authorizeSpotify("client", new AbortController().signal, identity),
      /Spotify/,
    );
  }
  assert.equal(network.mock.callCount(), 0);
});
