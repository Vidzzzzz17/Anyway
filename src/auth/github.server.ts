import {
  authorizationCodeGrantRequest,
  calculatePKCECodeChallenge,
  ClientSecretPost,
  generateRandomCodeVerifier,
  generateRandomState,
  processAuthorizationCodeResponse,
  validateAuthResponse,
} from "oauth4webapi";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";

const app = "anyway-github-sign-in";
const prefix = "/api/auth/github/";
const callback = prefix + "callback";
const flowCookie = "__Host-anyway-github-flow";
const sessionCookie = "__Host-anyway-session";
const FLOW_SECONDS = 600;
const SESSION_SECONDS = 8 * 60 * 60;

const github = {
  issuer: "https://github.com",
  authorization_endpoint: "https://github.com/login/oauth/authorize",
  token_endpoint: "https://github.com/login/oauth/access_token",
  code_challenge_methods_supported: ["S256"],
};

export type AuthEnv = {
  ANYWAY_AUTH_ORIGIN?: string | undefined;
  ANYWAY_AUTH_SECRET?: string | undefined;
  GITHUB_OAUTH_CLIENT_ID?: string | undefined;
  GITHUB_OAUTH_CLIENT_SECRET?: string | undefined;
};

type Profile = { id: number; login: string };
type CookiePurpose = "flow" | "session";

function settings(env: AuthEnv) {
  const {
    ANYWAY_AUTH_ORIGIN,
    ANYWAY_AUTH_SECRET,
    GITHUB_OAUTH_CLIENT_ID,
    GITHUB_OAUTH_CLIENT_SECRET,
  } = env;
  if (
    !ANYWAY_AUTH_ORIGIN ||
    !ANYWAY_AUTH_SECRET ||
    !GITHUB_OAUTH_CLIENT_ID ||
    !GITHUB_OAUTH_CLIENT_SECRET
  )
    return null;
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
    callback: origin.origin + callback,
    client: { client_id: GITHUB_OAUTH_CLIENT_ID },
    secret: GITHUB_OAUTH_CLIENT_SECRET,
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

/** Public-profile sign-in only. GitHub tokens stay server-side for one /user call. */
export async function handleGithubAuth(
  request: Request,
  env: AuthEnv,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(prefix)) return;
  const action = url.pathname.slice(prefix.length);
  if (!["start", "callback", "session", "logout"].includes(action))
    return reply({ error: "not_found" }, 404);
  const method = action === "logout" || action === "start" ? "POST" : "GET";
  if (request.method !== method) {
    return new Response(null, { status: 405, headers: headers({ Allow: method }) });
  }

  const config = settings(env);
  if (!config || config.origin !== url.origin) {
    return action === "session"
      ? reply({ configured: false, user: null })
      : reply({ error: "github_sign_in_unavailable" }, 503);
  }

  if (action === "session") {
    const data = await unseal(readCookie(request, sessionCookie), "session", config.key);
    return reply({ configured: true, user: profile(data) });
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
    const redirect = new URL(github.authorization_endpoint);
    redirect.search = new URLSearchParams({
      client_id: config.client.client_id,
      redirect_uri: config.callback,
      response_type: "code",
      state,
      code_challenge: await calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
      // No scopes: GitHub only needs to return public profile information.
    }).toString();
    const flow = await seal({ state, verifier }, "flow", config.key, FLOW_SECONDS);
    return move(redirect.href, [cookie(flowCookie, flow, FLOW_SECONDS)]);
  }

  const clear = cookie(flowCookie, "", 0);
  const failed = () => move("/app?auth=failed", [clear]);
  try {
    const flow = await unseal(readCookie(request, flowCookie), "flow", config.key);
    if (typeof flow?.["state"] !== "string" || typeof flow["verifier"] !== "string")
      return failed();
    const params = validateAuthResponse(github, config.client, url, flow["state"]);
    const tokenResponse = await authorizationCodeGrantRequest(
      github,
      config.client,
      ClientSecretPost(config.secret),
      params,
      config.callback,
      flow["verifier"],
      { signal: AbortSignal.timeout(10000) },
    );
    const tokens = await processAuthorizationCodeResponse(github, config.client, tokenResponse);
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
