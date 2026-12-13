// @vitest-environment node
import { calculatePKCECodeChallenge } from "oauth4webapi";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleAccountAuth } from "./github.server";
import server from "../server";

const origin = "https://anyway.substrate.vercel.app";
const env = {
  ANYWAY_AUTH_ORIGIN: origin,
  ANYWAY_AUTH_SECRET: Buffer.alloc(32, 7).toString("base64url"),
  GITHUB_OAUTH_CLIENT_ID: "test_client",
  GITHUB_OAUTH_CLIENT_SECRET: "test_secret",
};

async function call(path: string, init?: RequestInit) {
  const response = await server.fetch(
    new Request(origin + "/api/auth/github/" + path, init),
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
  const cookie = response.headers.getSetCookie()[0]!;
  expect(cookie).toMatch(
    /^__Host-anyway-github-flow=.+; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/,
  );
  expect(login.origin + login.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(login.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/github/callback");
  expect(login.searchParams.get("code_challenge_method")).toBe("S256");
  expect(login.searchParams.has("scope")).toBe(false);
  expect(login.searchParams.has("client_secret")).toBe(false);
  return { login, cookie: cookie.split(";")[0]!, state: login.searchParams.get("state")! };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Anyway GitHub identity", () => {
  it("accepts a 32-byte secret encoded in hex", async () => {
    const request = new Request(origin + "/api/auth/github/session");
    const response = await handleAccountAuth(request, {
      ...env,
      ANYWAY_AUTH_SECRET: Buffer.alloc(32, 7).toString("hex"),
    });
    expect(await response!.json()).toEqual({ configured: true, user: null });
  });

  it("preserves guest access when no credentials are configured", async () => {
    const request = new Request(origin + "/api/auth/github/session");
    const response = await handleAccountAuth(request, {});
    expect(await response!.json()).toEqual({ configured: false, user: null });
    expect(await handleAccountAuth(new Request(origin + "/app"), env)).toBeUndefined();
  });

  it("refuses alternate hosts and cross-origin sign-in or sign-out", async () => {
    const host = new Request("https://invalid.example/api/auth/github/start", { method: "POST" });
    expect((await handleAccountAuth(host, env))?.status).toBe(503);
    for (const route of ["start", "logout"]) {
      expect(
        (await call(route, { method: "POST", headers: { Origin: "https://invalid.example" } }))
          .status,
      ).toBe(403);
      expect((await call(route)).status).toBe(405);
    }
  });

  it("rejects a wrong state before exchanging the code", async () => {
    const flow = await begin();
    const outbound = vi.fn();
    vi.stubGlobal("fetch", outbound);
    const response = await call("callback?state=wrong&code=test", {
      headers: { Cookie: flow.cookie },
    });
    expect(response.headers.get("location")).toBe("/app?auth=failed");
    expect(response.headers.getSetCookie()[0]).toContain("Max-Age=0");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("exchanges only with the matching PKCE verifier and stores no GitHub token", async () => {
    const flow = await begin();
    const outbound = vi.fn(async (target: URL | string, init: RequestInit) => {
      if (String(target) === "https://github.com/login/oauth/access_token") {
        const params = new URLSearchParams(String(init.body));
        expect(params.get("code")).toBe("test-code");
        expect(params.get("redirect_uri")).toBe(origin + "/api/auth/github/callback");
        expect(await calculatePKCECodeChallenge(params.get("code_verifier")!)).toBe(
          flow.login.searchParams.get("code_challenge"),
        );
        return Response.json({
          access_token: "opaque-test-token",
          token_type: "bearer",
          scope: "",
        });
      }
      expect(String(target)).toBe("https://api.github.com/user");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer opaque-test-token");
      return Response.json({ id: 123, login: "test-user", email: "omit-me@example.invalid" });
    });
    vi.stubGlobal("fetch", outbound);
    const callback = await call("callback?state=" + flow.state + "&code=test-code", {
      headers: { Cookie: flow.cookie },
    });
    expect(callback.headers.get("location")).toBe("/app");
    expect(outbound).toHaveBeenCalledTimes(2);
    const session = callback.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-anyway-session="))!;
    expect(session).toMatch(/; Path=\/; Max-Age=28800; Secure; HttpOnly; SameSite=Lax$/);
    expect(session).not.toContain("opaque-test-token");
    const value = session.split(";")[0]!;
    const response = await call("session", { headers: { Cookie: value } });
    expect(await response.json()).toEqual({
      configured: true,
      user: { id: 123, login: "test-user" },
    });
    const index = value.lastIndexOf(".") + 1;
    const corrupt =
      value.slice(0, index) + (value[index] === "A" ? "B" : "A") + value.slice(index + 1);
    const rejected = await call("session", { headers: { Cookie: corrupt } });
    expect(await rejected.json()).toEqual({ configured: true, user: null });
    const logout = await call("logout", {
      method: "POST",
      headers: { Origin: origin, Cookie: value },
    });
    expect(logout.status).toBe(204);
    expect(logout.headers.getSetCookie()[0]).toContain("__Host-anyway-session=; Path=/; Max-Age=0");
  });

  it("rejects unexpected permissions without reading the profile", async () => {
    const flow = await begin();
    const outbound = vi.fn(async () =>
      Response.json({ access_token: "token", token_type: "bearer", scope: "repo" }),
    );
    vi.stubGlobal("fetch", outbound);
    const response = await call("callback?state=" + flow.state + "&code=test", {
      headers: { Cookie: flow.cookie },
    });
    expect(response.headers.get("location")).toBe("/app?auth=failed");
    expect(outbound).toHaveBeenCalledTimes(1);
  });
});
