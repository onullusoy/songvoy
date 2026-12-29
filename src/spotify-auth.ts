type Identity = Pick<
  typeof chrome.identity,
  "getRedirectURL" | "launchWebAuthFlow"
>;
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

// No pending grant, verifier or refresh token survives this invocation.
export async function authorizeSpotify(
  client: string,
  signal: AbortSignal,
  identity: Identity = chrome.identity,
  prompt = false,
) {
  if (!client)
    throw Error(
      "Spotify connection is unavailable in this build. Import files instead.",
    );
  signal.throwIfAborted();
  const callback = identity.getRedirectURL("spotify");
  const state = encode(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = encode(crypto.getRandomValues(new Uint8Array(64)));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const params = new URLSearchParams({
    response_type: "code",
    client_id: client,
    redirect_uri: callback,
    state,
    scope:
      "playlist-read-private playlist-read-collaborative user-library-read",
    ...(prompt && { show_dialog: "true" }),
    code_challenge_method: "S256",
    code_challenge: encode(new Uint8Array(digest)),
  });
  const result = await identity
    .launchWebAuthFlow({
      interactive: true,
      url: "https://accounts.spotify.com/authorize?" + params,
    })
    .catch(() => undefined);
  signal.throwIfAborted();
  if (!result)
    throw Error("Spotify sign-in closed. Reconnect or import files.");
  let redirect: URL;
  try {
    redirect = new URL(result);
  } catch {
    throw Error("Invalid Spotify response. Connect again.");
  }
  if (
    !redirect ||
    redirect.origin + redirect.pathname !== callback ||
    redirect.username ||
    redirect.password ||
    redirect.hash ||
    redirect.searchParams.getAll("state").length !== 1 ||
    redirect.searchParams.get("state") !== state
  )
    throw Error("Invalid Spotify response. Connect again.");
  const codes = redirect.searchParams.getAll("code");
  if (redirect.searchParams.has("error") || codes.length !== 1 || !codes[0])
    throw Error("Spotify access was not granted. Reconnect or import files.");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal,
    body: new URLSearchParams({
      client_id: client,
      grant_type: "authorization_code",
      code: codes[0],
      redirect_uri: callback,
      code_verifier: verifier,
    }),
  });
  const token =
    response.ok && (await response.json().catch(() => null))?.access_token;
  if (typeof token !== "string" || !token)
    throw Error("Spotify sign-in failed. Connect again.");
  return token;
}
