import { appleMusic } from "./apple-music.ts";

declare const GOOGLE_WEB_CLIENT_ID: string;
declare const APPLE_ENABLED: boolean;

type GoogleGrant = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  scope?: string;
};
type GoogleAuth = {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: GoogleGrant) => void;
    error_callback: () => void;
  }): { requestAccessToken(options: { prompt: string }): void };
};
type MusicInstance = {
  authorize(): Promise<string>;
  unauthorize(): Promise<void>;
};
type MusicSDK = {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
  }): Promise<MusicInstance>;
};
const sdk = window as Window & {
  google?: { accounts: { oauth2: GoogleAuth } };
  MusicKit?: MusicSDK;
};
const scope = "https://www.googleapis.com/auth/youtube.force-ssl";
let googleSession: { access: string; until: number } | undefined;
let appleSession:
  | { developer: string; user: string; id: string; instance: MusicInstance }
  | undefined;

function loadScript(url: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(
        Error(
          "Sign-in could not load. Check your connection or browser settings and retry.",
        ),
      );
    };
    const timer = setTimeout(fail, 20000);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = fail;
    script.src = url;
    document.head.append(script);
  });
}

export function forgetGoogle(access?: string) {
  if (!access || googleSession?.access === access) googleSession = undefined;
}
export async function webGoogle(signal: AbortSignal) {
  if (!GOOGLE_WEB_CLIENT_ID) throw Error("Google web sign-in is unavailable.");
  if (googleSession && googleSession.until > Date.now())
    return googleSession.access;
  googleSession = undefined;
  if (!sdk.google?.accounts?.oauth2)
    await loadScript("https://accounts.google.com/gsi/client");
  signal.throwIfAborted();
  const auth = sdk.google?.accounts?.oauth2;
  if (!auth) throw Error("Google sign-in is unavailable. Try again.");
  return new Promise<string>((resolve, reject) => {
    let ended = false;
    const finish = () => {
      ended = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      if (ended) return;
      finish();
      reject(
        signal.aborted
          ? signal.reason
          : Error(
              "Sign-in was cancelled or blocked. Allow pop-ups and try again.",
            ),
      );
    };
    const timer = setTimeout(cancel, 180000);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      auth
        .initTokenClient({
          client_id: GOOGLE_WEB_CLIENT_ID,
          scope,
          include_granted_scopes: false,
          error_callback: cancel,
          callback: (grant) => {
            if (ended) return;
            finish();
            if (
              grant.error ||
              !grant.access_token ||
              !grant.scope?.split(" ").includes(scope)
            ) {
              reject(
                Error(
                  "YouTube permission was not granted. Check your Google account permissions or continue with a file.",
                ),
              );
              return;
            }
            googleSession = {
              access: grant.access_token,
              until: Date.now() + 1000 * (Number(grant.expires_in || 0) - 60),
            };
            resolve(googleSession.access);
          },
        })
        .requestAccessToken({ prompt: "select_account" });
    } catch {
      cancel();
    }
  });
}

export async function forgetApple() {
  const session = appleSession;
  appleSession = undefined;
  if (session) await session.instance.unauthorize().catch(() => {});
}
export async function webApple(signal: AbortSignal) {
  if (!APPLE_ENABLED)
    throw Error("Apple Music is unavailable in this deployment.");
  if (!appleSession) {
    // A configured deployment signs a short-lived, origin-bound token server-side.
    const response = await fetch("/api/apple-developer-token", {
      signal,
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    });
    if (!response.ok) throw Error("Apple Music sign-in is unavailable.");
    const { developerToken } = await response.json();
    if (typeof developerToken !== "string" || !developerToken)
      throw Error("Apple Music configuration unavailable.");
    if (!sdk.MusicKit)
      await loadScript(
        "https://js-cdn.music.apple.com/musickit/v3/musickit.js",
      );
    signal.throwIfAborted();
    try {
      const instance = await sdk.MusicKit!.configure({
        developerToken,
        app: { name: "SongVoy", build: "0.8.0" },
      });
      const user = await instance.authorize();
      if (!user) throw Error();
      if (signal.aborted) {
        await instance.unauthorize();
        signal.throwIfAborted();
      }
      appleSession = {
        developer: developerToken,
        user,
        id: crypto.randomUUID(),
        instance,
      };
    } catch {
      signal.throwIfAborted();
      throw Error(
        "Apple Music sign-in failed. Check your subscription and allow pop-ups.",
      );
    }
  }
  return appleMusic(
    appleSession.developer,
    appleSession.user,
    signal,
    appleSession.id,
  );
}
