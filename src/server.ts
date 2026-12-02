type GlobalWithNodePaths = typeof globalThis & {
  __dirname?: string;
  __filename?: string;
};

if (typeof (globalThis as GlobalWithNodePaths).__dirname === "undefined") {
  (globalThis as GlobalWithNodePaths).__dirname = process.cwd();
}
if (typeof (globalThis as GlobalWithNodePaths).__filename === "undefined") {
  (globalThis as GlobalWithNodePaths).__filename = process.cwd();
}

import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

import { createApp, toWebHandler } from "h3";
import firebaseConfigHandler from "../server/api/firebase-config.get";
import generateHandler from "../server/api/generate.post";
import sessionHandler from "../server/api/session.post";
import ttsHandler from "../server/api/tts.post";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;
let apiWebHandlerPromise: ((req: Request) => Promise<Response>) | undefined;

function getApiWebHandler() {
  if (!apiWebHandlerPromise) {
    const app = createApp()
      .use("/api/firebase-config", firebaseConfigHandler)
      .use("/api/session", sessionHandler)
      .use("/api/generate", generateHandler)
      .use("/api/tts", ttsHandler);
    apiWebHandlerPromise = toWebHandler(app);
  }
  return apiWebHandlerPromise;
}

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
      const url = new URL(request.url);
      if (
        url.pathname === "/api/firebase-config" ||
        url.pathname === "/api/session" ||
        url.pathname === "/api/generate" ||
        url.pathname === "/api/tts" ||
        url.pathname.startsWith("/api/tts/")
      ) {
        if (env && typeof env === "object") {
          for (const [k, v] of Object.entries(env)) {
            if (typeof v === "string" && !process.env[k]) {
              process.env[k] = v;
            }
          }
        }
        const apiHandler = getApiWebHandler();
        return await apiHandler(request);
      }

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
