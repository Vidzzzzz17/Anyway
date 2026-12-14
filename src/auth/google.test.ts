// @vitest-environment node
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { calculatePKCECodeChallenge } from "oauth4webapi";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import server from "../server";
import { handleAccountAuth } from "./github.server";

const origin = "https://anyway.substrate.vercel.app";
const env = {
  ANYWAY_AUTH_ORIGIN: origin,
  ANYWAY_AUTH_SECRET: Buffer.alloc(32, 8).toString("hex"),
  GOOGLE_OAUTH_CLIENT_ID: "test.apps.googleusercontent.com",
  GOOGLE_OAUTH_CLIENT_SECRET: "not-a-real-google-secret",
};

let key: Awaited<ReturnType<typeof generateKeyPair>>;
let anotherKey: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: Awaited<ReturnType<typeof exportJWK>>;
beforeAll(async () => {
  [key, anotherKey] = await Promise.all([generateKeyPair("RS256"), generateKeyPair("RS256")]);
  jwk = { ...(await exportJWK(key.publicKey)), kid: "test-google-key", alg: "RS256", use: "sig" };
});
afterEach(() => vi.unstubAllGlobals());

async function call(path: string, init?: RequestInit) {
  const response = await server.fetch(
    new Request(origin + "/api/auth/google/" + path, init),
    env,
    {},
  );
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return response;
}

async function begin() {
  const response = await call("start", { method: "POST", headers: { Origin: origin } });
  expect(response.status).toBe(303);
  const login = new URL(response.headers.get("location")!);
  expect(login.origin + login.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(login.searchParams.get("scope")).toBe("openid profile");
  expect(login.searchParams.get("client_id")).toBe(env.GOOGLE_OAUTH_CLIENT_ID);
  expect(login.searchParams.get("code_challenge_method")).toBe("S256");
  expect(login.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/google/callback");
  expect(login.searchParams.get("access_type")).toBeNull();
  const cookie = response.headers.getSetCookie()[0]!;
  expect(cookie).toMatch(
    /^__Host-anyway-google-flow=.+; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/,
  );
  return {
    login,
    nonce: login.searchParams.get("nonce")!,
    state: login.searchParams.get("state")!,
    cookie: cookie.split(";")[0]!,
  };
}

type Flow = Awaited<ReturnType<typeof begin>>;

async function stageProvider(flow: Flow, claims: JWTPayload = {}, badKey = false) {
  const now = Math.floor(Date.now() / 1_000);
  const signed = await new SignJWT({
    iss: "https://accounts.google.com",
    aud: env.GOOGLE_OAUTH_CLIENT_ID,
    sub: "1234567890123",
    name: "Test Developer",
    email: "must-not-persist@example.invalid",
    iat: now,
    exp: now + 300,
    nonce: flow.nonce,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "test-google-key" })
    .sign(badKey ? anotherKey.privateKey : key.privateKey);

  const outbound = vi.fn(async (target: URL | string, init: RequestInit) => {
    if (String(target) === "https://oauth2.googleapis.com/token") {
      const params = new URLSearchParams(String(init.body));
      expect(params.get("code")).toBe("test-google-code");
      expect(params.get("redirect_uri")).toBe(origin + "/api/auth/google/callback");
      expect(await calculatePKCECodeChallenge(params.get("code_verifier")!)).toBe(
        flow.login.searchParams.get("code_challenge"),
      );
      return Response.json({
        access_token: "unused-token",
        token_type: "bearer",
        id_token: signed,
      });
    }
    expect(String(target)).toBe("https://www.googleapis.com/oauth2/v3/certs");
    return Response.json({ keys: [jwk] });
  });
  vi.stubGlobal("fetch", outbound);
  return outbound;
}

function exchange(flow: Flow, state = flow.state) {
  return call("callback?state=" + state + "&code=test-google-code", {
    headers: { Cookie: flow.cookie },
  });
}

describe("Anyway Google identity", () => {
  it("is off unless explicitly configured and does not affect guest /app", async () => {
    const disabled = await handleAccountAuth(new Request(origin + "/api/auth/google/session"), {});
    expect(await disabled!.json()).toEqual({ configured: false, user: null });
    expect(await handleAccountAuth(new Request(origin + "/app"), env)).toBeUndefined();
    expect(await (await call("session")).json()).toEqual({ configured: true, user: null });
  });

  it("pins origin for sign-in and sign-out", async () => {
    for (const route of ["start", "logout"]) {
      expect(
        (await call(route, { method: "POST", headers: { Origin: "https://example.invalid" } }))
          .status,
      ).toBe(403);
      expect((await call(route)).status).toBe(405);
    }
  });

  it("rejects wrong state before using the token endpoint", async () => {
    const flow = await begin();
    const outbound = await stageProvider(flow);
    const response = await exchange(flow, "wrong");
    expect(response.headers.get("location")).toBe("/app?auth=google-failed");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("validates Google RSA signatures, returns only the minimal identity, and supports logout", async () => {
    const flow = await begin();
    const outbound = await stageProvider(flow);
    const response = await exchange(flow);
    expect(response.headers.get("location")).toBe("/app");
    expect(outbound.mock.calls.map(([target]) => String(target))).toContain(
      "https://oauth2.googleapis.com/token",
    );
    expect(outbound.mock.calls.map(([target]) => String(target))).toContain(
      "https://www.googleapis.com/oauth2/v3/certs",
    );
    const session = response.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-anyway-session="))!
      .split(";")[0]!;
    const profile = await call("session", { headers: { Cookie: session } });
    expect(await profile.json()).toEqual({
      configured: true,
      user: { provider: "google", id: "1234567890123", name: "Test Developer" },
    });
    const github = await handleAccountAuth(
      new Request(origin + "/api/auth/github/session", { headers: { Cookie: session } }),
      { ...env, GITHUB_OAUTH_CLIENT_ID: "github", GITHUB_OAUTH_CLIENT_SECRET: "github" },
    );
    expect(await github!.json()).toEqual({ configured: true, user: null });
    const out = await call("logout", {
      method: "POST",
      headers: { Origin: origin, Cookie: session },
    });
    expect(out.status).toBe(204);
    expect(out.headers.getSetCookie()[0]).toContain("__Host-anyway-session=; Path=/; Max-Age=0");
  });

  it.each([
    ["forged signature", {}, true],
    ["wrong nonce", { nonce: "wrong" }, false],
    ["wrong issuer", { iss: "https://example.invalid" }, false],
    ["wrong audience", { aud: "wrong" }, false],
    ["wrong authorized party", { azp: "wrong" }, false],
    ["expired token", { exp: 1 }, false],
  ] as const)("rejects %s without issuing a session", async (_name, claims, badKey) => {
    const flow = await begin();
    await stageProvider(flow, claims, badKey);
    const response = await exchange(flow);
    expect(response.headers.get("location")).toBe("/app?auth=google-failed");
    expect(
      response.headers.getSetCookie().some((c) => c.startsWith("__Host-anyway-session=")),
    ).toBe(false);
  });
});
