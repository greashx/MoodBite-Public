import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
if (typeof globalThis.__dirname === "undefined") {
  globalThis.__dirname = rootDir;
}
if (typeof globalThis.__filename === "undefined") {
  globalThis.__filename = path.join(rootDir, "index.mjs");
}

async function postbuild() {
  const rootDir = process.cwd();
  const outputPublic = path.join(rootDir, ".output", "public");
  const distDir = path.join(rootDir, "dist");
  const serverEntry = path.join(rootDir, ".output", "server", "index.mjs");

  // 1. Clean dist and copy all static assets from .output/public
  if (fs.existsSync(outputPublic)) {
    fs.rmSync(distDir, { recursive: true, force: true });
    fs.mkdirSync(distDir, { recursive: true });
    fs.cpSync(outputPublic, distDir, { recursive: true });

    // Stamp deterministic build cache version in sw.js across .output/public and dist
    const assetsDir = path.join(outputPublic, "assets");
    const assetList = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).sort() : [];
    const buildStamp = createHash("sha256").update(assetList.join("|")).digest("hex").slice(0, 8);
    const stampedCacheName = `moodbite-shell-${buildStamp}`;
    for (const swPath of [path.join(outputPublic, "sw.js"), path.join(distDir, "sw.js")]) {
      if (fs.existsSync(swPath)) {
        const swSrc = fs.readFileSync(swPath, "utf-8");
        const updatedSw = swSrc.replace(
          /const CACHE_NAME = "moodbite-shell-[^"]+";/,
          `const CACHE_NAME = "${stampedCacheName}";`,
        );
        fs.writeFileSync(swPath, updatedSw, "utf-8");
      }
    }
  } else {
    throw new Error(".output/public not found. Run vite build first.");
  }

  // 2. Prerender root static index.html using the TanStack Start Nitro server entry
  if (fs.existsSync(serverEntry)) {
    const serverModule = await import(pathToFileURL(serverEntry).href);
    const handler = serverModule.default;
    const req = new Request("https://localhost/", {
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    const env = { ASSETS: { fetch: () => new Response("Not Found", { status: 404 }) } };
    const ctx = { waitUntil: () => {} };

    const res = await handler.fetch(req, env, ctx);
    const html = await res.text();

    if (res.status >= 400 || !html.includes("<html")) {
      throw new Error(`Failed to generate static index.html. Status: ${res.status}`);
    }

    fs.writeFileSync(path.join(distDir, "index.html"), html, "utf-8");
    console.log(`[postbuild] Generated static dist/index.html (${html.length} bytes)`);
  } else {
    throw new Error(`Server entry not found at ${serverEntry}`);
  }
}

postbuild().catch((err) => {
  console.error("[postbuild] Error:", err);
  process.exit(1);
});
