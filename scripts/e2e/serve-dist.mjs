#!/usr/bin/env node
// Serves a built app folder for the E2E smoke tests, so they run against the
// artifact a deploy publishes instead of the Vite dev server.
//
//   node scripts/e2e/serve-dist.mjs <dist-dir> <port>
//
// E2E_BASE_URL is the --base the app was built with:
// - an absolute URL (https://<org>.github.io/<repo>/, what deploys use): every
//   occurrence in text responses is rewritten to "/" on the fly, so the build
//   loads from this server; the files on disk stay untouched;
// - a path other than "/" (/geoportal/): that prefix is stripped from requests;
// - "/" or unset: served as is.
// Unknown paths fall back to index.html.
import { createServer } from "node:http";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

const [dirArg, portArg] = process.argv.slice(2);
if (!dirArg || !portArg) {
  console.error("usage: serve-dist.mjs <dist-dir> <port>");
  process.exit(2);
}
const root = resolve(dirArg);
const port = Number(portArg);
const base = process.env.E2E_BASE_URL || "/";
const rewriteBase = /^https?:\/\//.test(base) ? base : "";
const pathBase = !rewriteBase && base.startsWith("/") && base !== "/" ? base : "";
if (!existsSync(join(root, "index.html"))) {
  console.error(`[serve-dist] no index.html in ${root}`);
  process.exit(1);
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".map": "application/json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".pbf": "application/x-protobuf",
};
const textTypes = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest"]);

// listen() without a host takes IPv4 and IPv6, so "localhost" resolves either way.
createServer(async (req, res) => {
  let path = decodeURIComponent((req.url || "/").split("?")[0]);
  if (pathBase && path.startsWith(pathBase)) {
    path = "/" + path.slice(pathBase.length);
  }
  let file = resolve(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, "index.html");
  }
  const ext = extname(file);
  let body = await readFile(file);
  if (rewriteBase && textTypes.has(ext)) {
    body = Buffer.from(body.toString("utf8").split(rewriteBase).join("/"));
  }
  res.writeHead(200, {
    "content-type": mime[ext] || "application/octet-stream",
    "cache-control": "no-store",
  });
  res.end(body);
}).listen(port, () => {
  console.log(`[serve-dist] ${root} on http://localhost:${port}`);
});
