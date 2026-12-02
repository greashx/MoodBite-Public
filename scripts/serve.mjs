import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";

// Polyfill CommonJS globals for bundled packages requiring __dirname/__filename
if (typeof globalThis.__dirname === "undefined") {
  globalThis.__dirname = process.cwd();
}
if (typeof globalThis.__filename === "undefined") {
  globalThis.__filename = path.join(process.cwd(), "index.mjs");
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), geolocation=(), payment=()",
};

function resolvePublicAsset(publicDir, urlPathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  const safePath = decodedPath.replace(/^\/+/, "");
  if (!safePath || safePath.includes("\0") || safePath.includes("..")) return null;
  const resolvedPublicDir = path.resolve(publicDir);
  const candidate = path.resolve(resolvedPublicDir, safePath);
  if (!candidate.startsWith(resolvedPublicDir + path.sep)) return null;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return null;
}

async function startServer() {
  const rootDir = process.cwd();
  const publicDir = path.join(rootDir, ".output", "public");
  const serverEntry = path.join(rootDir, ".output", "server", "index.mjs");

  const serverModule = await import(pathToFileURL(serverEntry).href);
  const handler = serverModule.default;

  const assetsBinding = {
    fetch: async (req) => {
      const reqUrl = new URL(typeof req === "string" ? req : req.url);
      const filePath = resolvePublicAsset(publicDir, reqUrl.pathname);
      if (!filePath) {
        return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
      }
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const cacheControl = reqUrl.pathname.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600";
      const body = await fs.promises.readFile(filePath);
      return new Response(body, {
        status: 200,
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": contentType,
          "Cache-Control": cacheControl,
        },
      });
    },
  };

  const server = http.createServer(async (nodeReq, nodeRes) => {
    try {
      const rawProto = Array.isArray(nodeReq.headers["x-forwarded-proto"])
        ? nodeReq.headers["x-forwarded-proto"][0]
        : nodeReq.headers["x-forwarded-proto"];
      const normalizedProto =
        String(rawProto || "http")
          .split(",")[0]
          .trim()
          .toLowerCase() === "https"
          ? "https"
          : "http";
      const rawHost = Array.isArray(nodeReq.headers["host"])
        ? nodeReq.headers["host"][0]
        : nodeReq.headers["host"];
      const safeHost = String(rawHost || "localhost").trim() || "localhost";
      let url;
      try {
        url = new URL(nodeReq.url || "/", `${normalizedProto}://${safeHost}`);
      } catch {
        nodeRes.statusCode = 400;
        nodeRes.end("Bad Request");
        return;
      }

      if (
        (nodeReq.method === "GET" || nodeReq.method === "HEAD") &&
        url.pathname !== "/" &&
        !url.pathname.startsWith("/api/")
      ) {
        const staticFile = resolvePublicAsset(publicDir, url.pathname);
        if (staticFile) {
          const ext = path.extname(staticFile).toLowerCase();
          const contentType = MIME_TYPES[ext] || "application/octet-stream";
          const cacheControl = url.pathname.startsWith("/assets/")
            ? "public, max-age=31536000, immutable"
            : "public, max-age=3600";
          nodeRes.statusCode = 200;
          nodeRes.setHeader("Content-Type", contentType);
          nodeRes.setHeader("Cache-Control", cacheControl);
          for (const [hdrKey, hdrVal] of Object.entries(SECURITY_HEADERS)) {
            nodeRes.setHeader(hdrKey, hdrVal);
          }
          if (nodeReq.method === "HEAD") {
            nodeRes.end();
            return;
          }
          fs.createReadStream(staticFile).pipe(nodeRes);
          return;
        }
      }

      const headers = new Headers();
      for (const [key, val] of Object.entries(nodeReq.headers)) {
        if (val !== undefined) {
          if (Array.isArray(val)) {
            val.forEach((v) => headers.append(key, v));
          } else {
            headers.set(key, val);
          }
        }
      }

      const reqAbortController = new AbortController();
      const onDisconnect = () => {
        if (!nodeRes.writableFinished) {
          reqAbortController.abort();
        }
      };
      nodeReq.once("aborted", onDisconnect);
      nodeRes.once("close", onDisconnect);

      const init = {
        method: nodeReq.method,
        headers,
        signal: reqAbortController.signal,
      };

      if (nodeReq.method !== "GET" && nodeReq.method !== "HEAD") {
        init.body = Readable.toWeb(nodeReq);
        init.duplex = "half";
      }

      const webReq = new Request(url.href, init);
      const env = { ...process.env, ASSETS: assetsBinding };
      const ctx = {
        waitUntil: () => {},
        context: {
          waitUntil: () => {},
        },
      };

      let webRes;
      try {
        webRes = await handler.fetch(webReq, env, ctx);
      } finally {
        nodeReq.removeListener("aborted", onDisconnect);
        nodeRes.removeListener("close", onDisconnect);
      }

      nodeRes.statusCode = webRes.status;
      webRes.headers.forEach((val, key) => {
        nodeRes.setHeader(key, val);
      });
      for (const [hdrKey, hdrVal] of Object.entries(SECURITY_HEADERS)) {
        if (!webRes.headers.has(hdrKey)) {
          nodeRes.setHeader(hdrKey, hdrVal);
        }
      }

      if (webRes.body) {
        const reader = webRes.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          nodeRes.write(value);
        }
      }
      nodeRes.end();
    } catch (err) {
      console.error("[serve] Unhandled error:", err);
      if (!nodeRes.headersSent) {
        nodeRes.statusCode = 500;
        nodeRes.setHeader("Content-Type", "application/json");
        nodeRes.end(JSON.stringify({ error: "Internal Server Error" }));
      }
    }
  });

  const port = parseInt(process.env.PORT || "8080", 10);
  const host = process.env.HOST || "0.0.0.0";

  server.listen(port, host, () => {
    console.log(`[MoodBite Server] Running on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error("[serve] Startup failure:", err);
  process.exit(1);
});
