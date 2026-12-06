import { toNodeListener } from "h3/node";
import type { ViteDevServer } from "vite";
import { loadEnv } from "vite";
import dotenv from "dotenv";

// Pre-load .env into process.env at module startup
dotenv.config();

export function devApiProxyPlugin() {
  return {
    name: "dev-api-proxy",
    configureServer(server: ViteDevServer) {
      // Also load via Vite's loadEnv to capture .env, .env.local, .env.[mode] without prefix restriction
      const loadedEnv = loadEnv(server.config.mode || "development", process.cwd(), "");
      for (const [key, val] of Object.entries(loadedEnv)) {
        if (key.startsWith("VITE_") && key.endsWith("_API_KEY")) {
          delete process.env[key];
          continue;
        }
        if (!process.env[key] && val) {
          process.env[key] = val;
        }
      }

      server.middlewares.use("/api/generate", async (req, res, next) => {
        if (req.method === "POST" || req.method === "OPTIONS") {
          try {
            // Use Vite's SSR module loader to compile TS and resolve aliases on the fly!
            const mod = await server.ssrLoadModule("/server/api/generate.post.ts");
            const handler = mod["default"];
            if (handler) {
              toNodeListener(handler)(req, res);
              return;
            }
          } catch (err) {
            console.error("Error loading dev API proxy for /api/generate:", err);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "Internal Dev Proxy Error" }));
            return;
          }
        }
        next();
      });

      server.middlewares.use("/api/ai-provider", async (req, res, next) => {
        if (req.method === "POST" || req.method === "OPTIONS") {
          try {
            const mod = await server.ssrLoadModule("/server/api/ai-provider.post.ts");
            const handler = mod["default"];
            if (handler) {
              toNodeListener(handler)(req, res);
              return;
            }
          } catch (err) {
            console.error("Error loading dev API proxy for /api/ai-provider:", err);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "Internal Dev Proxy Error" }));
            return;
          }
        }
        next();
      });

      server.middlewares.use("/api/tts", async (req, res, next) => {
        try {
          const mod = await server.ssrLoadModule("/server/api/tts.post.ts");
          const handler = mod["default"];
          if (handler) {
            toNodeListener(handler)(req, res);
            return;
          }
        } catch (err) {
          console.error("Error loading dev API proxy for /api/tts:", err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Internal Dev Proxy Error" }));
          return;
        }
        next();
      });

      server.middlewares.use("/api/session", async (req, res, next) => {
        if (req.method === "POST" || req.method === "OPTIONS") {
          try {
            const mod = await server.ssrLoadModule("/server/api/session.post.ts");
            const handler = mod["default"];
            if (handler) {
              toNodeListener(handler)(req, res);
              return;
            }
          } catch (err) {
            console.error("Error loading dev API proxy for /api/session:", err);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "Internal Dev Proxy Error" }));
            return;
          }
        }
        next();
      });

      server.middlewares.use("/api/firebase-config", async (req, res, next) => {
        try {
          const mod = await server.ssrLoadModule("/server/api/firebase-config.get.ts");
          const handler = mod["default"];
          if (handler) {
            toNodeListener(handler)(req, res);
            return;
          }
        } catch (err) {
          console.error("Error loading dev API proxy for /api/firebase-config:", err);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ configured: false, config: null }));
          return;
        }
        next();
      });
    },
  };
}
