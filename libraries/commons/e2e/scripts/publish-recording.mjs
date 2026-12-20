#!/usr/bin/env node
// Prepares a fresh e2e recording for upload to assets.cismet.de.
//
//   node libraries/commons/e2e/scripts/publish-recording.mjs <e2e project dir> <name>
//   e.g. ... e2e/geoportal/geoportal default-view-start
//
// Takes cookie and credential headers out of <project>/recordings/<name>.har,
// gzips the result into
// <project>/recordings/<app>-<name>-<sha256 of the gz, first 12>.har.gz,
// writes the entry into <project>/recordings.json and prints the scp line.
// It never uploads.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const UPLOAD_TARGET = "dboxy:1010-updates.cismet.de/docs/cache/e2e-recordings/";
const PUBLIC_BASE = "https://assets.cismet.de/cache/e2e-recordings";

const [projectArg, name] = process.argv.slice(2);
if (!projectArg || !name) {
  console.error(
    "usage: publish-recording.mjs <e2e project dir> <name>  (e.g. e2e/geoportal/geoportal default-view-start)"
  );
  process.exit(1);
}

const projectDir = resolve(projectArg);
const app = basename(projectDir);
const source = join(projectDir, "recordings", `${name}.har`);
const manifestPath = join(projectDir, "recordings.json");

if (!existsSync(source)) {
  console.error(
    `No recording at ${source}. Record it with E2E_RECORD=1 first.`
  );
  process.exit(1);
}

// The published file is public. Servers hand out cookies to anonymous visitors
// as well (e.g. the load balancer cookie of sgx.geodatenzentrum.de); those and
// any credential header are taken out. Replay does not need them.
const PRIVATE_HEADERS = new Set([
  "set-cookie",
  "cookie",
  "authorization",
  "proxy-authorization",
]);
const har = JSON.parse(readFileSync(source, "utf8"));
let removedHeaders = 0;
for (const entry of har.log.entries) {
  for (const message of [entry.request, entry.response]) {
    const kept = (message.headers ?? []).filter(
      (header) => !PRIVATE_HEADERS.has(header.name.toLowerCase())
    );
    removedHeaders += (message.headers ?? []).length - kept.length;
    message.headers = kept;
    if (message.cookies) message.cookies = [];
  }
}

// zlib writes no file name and mtime 0 into the header: same HAR, same hash.
const gz = gzipSync(Buffer.from(JSON.stringify(har)), { level: 9 });
const sha256 = createHash("sha256").update(gz).digest("hex");
const file = `${app}-${name}-${sha256.slice(0, 12)}.har.gz`;
const bytes = gz.length;
writeFileSync(join(projectDir, "recordings", file), gz);

const manifest = existsSync(manifestPath)
  ? JSON.parse(readFileSync(manifestPath, "utf8"))
  : { recordings: [] };
const entry = {
  name,
  file,
  sha256,
  bytes,
  recordedAt: statSync(source).mtime.toISOString(),
};
manifest.recordings = [
  ...manifest.recordings.filter((r) => r.name !== name),
  entry,
].sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

console.log(`cookie and credential headers removed: ${removedHeaders}`);
console.log(`manifest: ${manifestPath}`);
console.log(JSON.stringify(entry, null, 2));
console.log("\nupload (needs a go, the host is public):");
console.log(`  scp ${join(projectArg, "recordings", file)} ${UPLOAD_TARGET}`);
console.log(`\npublic URL: ${PUBLIC_BASE}/${file}`);
