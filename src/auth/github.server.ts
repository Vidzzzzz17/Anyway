import {
  authorizationCodeGrantRequest,
  calculatePKCECodeChallenge,
  ClientSecretPost,
  generateRandomCodeVerifier,
  generateRandomState,
  processAuthorizationCodeResponse,
  validateAuthResponse,
} from "oauth4webapi";
import { createRemoteJWKSet, EncryptJWT, jwtDecrypt, jwtVerify, type JWTPayload } from "jose";

const app = "anyway-github-sign-in";
const authPath = "/api/auth/";
const sessionCookie = "__Host-anyway-session";
const FLOW_SECONDS = 600;
const SESSION_SECONDS = 8 * 60 * 60;

const github = {
  issuer: "https://github.com",
  authorization_endpoint: "https://github.com/login/oauth/authorize",
  token_endpoint: "https://github.com/login/oauth/access_token",
  code_challenge_methods_supported: ["S256"],
};

const google = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  token_endpoint: "https://oauth2.googleapis.com/token",
  code_challenge_methods_supported: ["S256"],
};
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), {
  timeoutDuration: 5_000,
});

export type AuthEnv = {
  ANYWAY_AUTH_ORIGIN?: string | undefined;
  ANYWAY_AUTH_SECRET?: string | undefined;
  GITHUB_OAUTH_CLIENT_ID?: string | undefined;
  GITHUB_OAUTH_CLIENT_SECRET?: string | undefined;
  GOOGLE_OAUTH_CLIENT_ID?: string | undefined;
  GOOGLE_OAUTH_CLIENT_SECRET?: string | undefined;
};

type Profile = { id: number; login: string };
type Provider = "github" | "google";
type GoogleProfile = { provider: "google"; id: string; name: string };
type CookiePurpose = "flow" | "google-flow" | "session";

function settings(env: AuthEnv, provider: Provider) {
  const { ANYWAY_AUTH_ORIGIN, ANYWAY_AUTH_SECRET } = env;
  const clientId = provider === "google" ? env.GOOGLE_OAUTH_CLIENT_ID : env.GITHUB_OAUTH_CLIENT_ID;
  const secret =
    provider === "google" ? env.GOOGLE_OAUTH_CLIENT_SECRET : env.GITHUB_OAUTH_CLIENT_SECRET;
  if (!ANYWAY_AUTH_ORIGIN || !ANYWAY_AUTH_SECRET || !clientId || !secret) return null;
  // Require 256 random bits, encoded as base64url or hex (not a phrase).
  const hex = /^[a-fA-F0-9]{64}$/.test(ANYWAY_AUTH_SECRET);
  if (!hex && !/^[A-Za-z0-9_-]{43}$/.test(ANYWAY_AUTH_SECRET)) return null;
  let origin: URL;
  try {
    origin = new URL(ANYWAY_AUTH_ORIGIN);
  } catch {
    return null;
  }
  if (origin.protocol !== "https:" || origin.origin !== ANYWAY_AUTH_ORIGIN) return null;
  const key = hex
    ? Uint8Array.from(ANYWAY_AUTH_SECRET.match(/../g)!, (byte) => parseInt(byte, 16))
    : Uint8Array.from(atob(ANYWAY_AUTH_SECRET.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
        c.charCodeAt(0),
      );
  return {
    origin: origin.origin,
    key,
    callback: origin.origin + authPath + provider + "/callback",
    client: { client_id: clientId },
    secret,
  };
}

function readCookie(request: Request, name: string) {
  for (const pair of (request.headers.get("cookie") ?? "").split(";")) {
    const value = pair.trim();
    if (value.startsWith(name + "=")) return value.slice(name.length + 1);
  }
  return undefined;
}

function cookie(name: string, value: string, age: number) {
  return name + "=" + value + "; Path=/; Max-Age=" + age + "; Secure; HttpOnly; SameSite=Lax";
}

function headers(extra?: HeadersInit) {
  const result = new Headers(extra);
  result.set("Cache-Control", "private, no-store");
  result.set("Referrer-Policy", "no-referrer");
  result.set("X-Content-Type-Options", "nosniff");
  return result;
}

function move(location: string, cookies: string[] = []) {
  const h = headers({ Location: location });
  for (const value of cookies) h.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers: h });
}

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: headers() });
}

function seal(payload: JWTPayload, purpose: CookiePurpose, key: Uint8Array, age: number) {
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(app)
    .setAudience(purpose)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + age)
    .encrypt(key);
}

async function unseal(raw: string | undefined, purpose: CookiePurpose, key: Uint8Array) {
  if (!raw || raw.length > 2500) return null;
  try {
    const { payload } = await jwtDecrypt(raw, key, {
      issuer: app,
      audience: purpose,
      requiredClaims: ["iat", "exp"],
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    return payload;
  } catch {
    return null;
  }
}

function profile(value: unknown): Profile | null {
  if (!value || typeof value !== "object") return null;
  const { id, login } = value as { id?: unknown; login?: unknown };
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof login !== "string" ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(login)
  )
    return null;
  return { id, login };
}

function googleProfile(value: unknown): GoogleProfile | null {
  if (!value || typeof value !== "object") return null;
  const { provider, id, name } = value as Partial<GoogleProfile>;
  if (
    provider !== "google" ||
    typeof id !== "string" ||
    !/^[!-~]{1,255}$/.test(id) ||
    typeof name !== "string" ||
    name.length > 80
  )
    return null;
  return { provider, id, name };
}

/** Profile sign-in only. Provider tokens are never persisted or returned to the browser. */
export async function handleAccountAuth(
  request: Request,
  env: AuthEnv,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const match = /^\/api\/auth\/(github|google)\/(.*)$/.exec(url.pathname);
  if (!match) return;
  const provider = match[1] as Provider;
  const action = match[2]!;
  const flowCookie = "__Host-anyway-" + provider + "-flow";
  const flowPurpose = provider === "google" ? "google-flow" : "flow";
  const authorizationServer = provider === "google" ? google : github;
  if (!["start", "callback", "session", "logout"].includes(action))
    return reply({ error: "not_found" }, 404);
  const method = action === "logout" || action === "start" ? "POST" : "GET";
  if (request.method !== method) {
    return new Response(null, { status: 405, headers: headers({ Allow: method }) });
  }

  const config = settings(env, provider);
  if (!config || config.origin !== url.origin) {
    return action === "session"
      ? reply({ configured: false, user: null })
      : reply({ error: provider + "_sign_in_unavailable" }, 503);
  }

  if (action === "session") {
    const data = await unseal(readCookie(request, sessionCookie), "session", config.key);
    return reply({
      configured: true,
      user: provider === "google" ? googleProfile(data) : profile(data),
    });
  }

  if (method === "POST" && request.headers.get("origin") !== config.origin) {
    return reply({ error: "invalid_origin" }, 403);
  }

  if (action === "logout") {
    const h = headers();
    h.append("Set-Cookie", cookie(sessionCookie, "", 0));
    h.append("Set-Cookie", cookie(flowCookie, "", 0));
    return new Response(null, { status: 204, headers: h });
  }

  if (action === "start") {
    const state = generateRandomState();
    const verifier = generateRandomCodeVerifier();
    const nonce = provider === "google" ? generateRandomState() : undefined;
    const redirect = new URL(authorizationServer.authorization_endpoint);
    redirect.search = new URLSearchParams({
      client_id: config.client.client_id,
      redirect_uri: config.callback,
      response_type: "code",
      state,
      code_challenge: await calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
      // No scopes: GitHub only needs to return public profile information.
    }).toString();
    if (nonce) {
      redirect.searchParams.set("scope", "openid profile");
      redirect.searchParams.set("nonce", nonce);
      redirect.searchParams.set("prompt", "select_account");
    }
    const flow = await seal(
      { state, verifier, ...(nonce ? { nonce } : {}) },
      flowPurpose,
      config.key,
      FLOW_SECONDS,
    );
    return move(redirect.href, [cookie(flowCookie, flow, FLOW_SECONDS)]);
  }

  const clear = cookie(flowCookie, "", 0);
  const failed = () =>
    move(provider === "google" ? "/app?auth=google-failed" : "/app?auth=failed", [clear]);
  try {
    const flow = await unseal(readCookie(request, flowCookie), flowPurpose, config.key);
    if (typeof flow?.["state"] !== "string" || typeof flow["verifier"] !== "string")
      return failed();
    const nonce = flow["nonce"];
    if (provider === "google" && typeof nonce !== "string") return failed();
    const params = validateAuthResponse(authorizationServer, config.client, url, flow["state"]);
    const tokenResponse = await authorizationCodeGrantRequest(
      authorizationServer,
      config.client,
      ClientSecretPost(config.secret),
      params,
      config.callback,
      flow["verifier"],
      { signal: AbortSignal.timeout(10000) },
    );
    const tokens = await processAuthorizationCodeResponse(
      authorizationServer,
      config.client,
      tokenResponse,
      provider === "google" && typeof nonce === "string" ? { expectedNonce: nonce } : undefined,
    );
    if (provider === "google") {
      if (!tokens.id_token || typeof nonce !== "string") return failed();
      // oauth4webapi validates OIDC protocol claims; additionally verify Google's
      // signature with Google's pinned, automatically rotating JWKS.
      const { payload } = await jwtVerify(tokens.id_token, googleKeys, {
        issuer: google.issuer,
        audience: config.client.client_id,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "iat", "exp", "nonce"],
        maxTokenAge: "10 minutes",
        clockTolerance: 30,
      });
      if (
        payload["nonce"] !== nonce ||
        (payload["azp"] !== undefined && payload["azp"] !== config.client.client_id) ||
        (Array.isArray(payload.aud) &&
          payload.aud.length > 1 &&
          payload["azp"] !== config.client.client_id)
      )
        return failed();
      const name =
        typeof payload["name"] === "string"
          ? payload["name"]
              .replace(/[\u0000-\u001f\u007f]/g, "")
              .trim()
              .slice(0, 80)
          : "";
      const user = googleProfile({ provider, id: payload.sub, name: name || "Google account" });
      if (!user) return failed();
      const session = await seal(user, "session", config.key, SESSION_SECONDS);
      return move("/app", [clear, cookie(sessionCookie, session, SESSION_SECONDS)]);
    }
    if (tokens.token_type.toLowerCase() !== "bearer" || (tokens.scope ?? "").trim())
      return failed();
    const userResponse = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: "Bearer " + tokens.access_token,
        Accept: "application/vnd.github+json",
        "User-Agent": "Anyway-GitHub-Sign-In",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      // A location unexpectedly returned by GitHub must not receive a token.
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!userResponse.ok) return failed();
    const user = profile(await userResponse.json());
    if (!user) return failed();
    const session = await seal(user, "session", config.key, SESSION_SECONDS);
    return move("/app", [clear, cookie(sessionCookie, session, SESSION_SECONDS)]);
  } catch {
    // Keep codes/tokens and provider error messages out of responses and logs.
    return failed();
  }
}
