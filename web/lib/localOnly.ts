// Sign-in off = this computer only. No Next imports: scripts/serve.mjs, proxy.ts and node --test all load this.
type Env = Record<string, string | undefined>;

const allowNetwork = (env: Env) => env.ALLOW_NETWORK_WITHOUT_SIGN_IN === "1";

/** How scripts/serve.mjs starts Next. Local = nobody else can connect; the last -H wins, so extra arguments can't undo it. */
export function launch(args: string[], env: Env) {
  const local = !env.GOOGLE_CLIENT_ID && !allowNetwork(env);
  return { local, args: local ? [...args, "-H", "127.0.0.1"] : args };
}

/**
 * May the proxy serve this request while sign-in is off? KSCOUT_LOCAL_ONLY is set by serve.mjs when it binds to
 * 127.0.0.1, so any other way of starting (Vercel, a bare `next start`) stays closed. The Host check is only an extra:
 * it stops a web page whose name was pointed at 127.0.0.1 from reading the app through this computer's browser.
 * The Origin check stops another site, open in that same browser, from writing here. Browsers send it on every write.
 */
export const openWithoutSignIn = (env: Env, host: string | null, origin: string | null) =>
  allowNetwork(env) || (env.KSCOUT_LOCAL_ONLY === "1" && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host ?? "")
    && (origin === null || origin.toLowerCase() === `http://${host}`.toLowerCase()));

export const CLOSED = "KalipScout is closed: Google sign-in is not set up (GOOGLE_CLIENT_ID is missing). " +
  "To use it on this computer only, start it with `npm run dev` or `npm start` and open it at localhost. " +
  "To put it online, set up sign-in: docs/google-sign-in.md.";
