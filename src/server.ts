import "./lib/error-capture";

import { handleAccountAuth, type AuthEnv } from "./auth/github.server";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const originEnv = typeof env === "object" && env !== null ? (env as AuthEnv) : {};
      const processEnv = typeof process !== "undefined" ? process.env : {};
      const auth = await handleAccountAuth(request, {
        ANYWAY_AUTH_ORIGIN: originEnv.ANYWAY_AUTH_ORIGIN ?? processEnv["ANYWAY_AUTH_ORIGIN"],
        ANYWAY_AUTH_SECRET: originEnv.ANYWAY_AUTH_SECRET ?? processEnv["ANYWAY_AUTH_SECRET"],
        GITHUB_OAUTH_CLIENT_ID:
          originEnv.GITHUB_OAUTH_CLIENT_ID ?? processEnv["GITHUB_OAUTH_CLIENT_ID"],
        GITHUB_OAUTH_CLIENT_SECRET:
          originEnv.GITHUB_OAUTH_CLIENT_SECRET ?? processEnv["GITHUB_OAUTH_CLIENT_SECRET"],
        GOOGLE_OAUTH_CLIENT_ID:
          originEnv.GOOGLE_OAUTH_CLIENT_ID ?? processEnv["GOOGLE_OAUTH_CLIENT_ID"],
        GOOGLE_OAUTH_CLIENT_SECRET:
          originEnv.GOOGLE_OAUTH_CLIENT_SECRET ?? processEnv["GOOGLE_OAUTH_CLIENT_SECRET"],
      });
      if (auth) return auth;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
