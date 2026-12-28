import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

// A recording is one HAR file with embedded response bodies. Locally it lives
// in the e2e project's `recordings/` folder (git-ignored); published it is
// gzipped as `<app>-<name>-<sha256, first 12>.har.gz` on assets.cismet.de and
// listed in the project's `recordings.json`.

export type RecordingEntry = {
  /** Name the spec uses, e.g. `default-view-start`. */
  name: string;
  /** Published file name, `<app>-<name>-<sha256, first 12>.har.gz`. */
  file: string;
  /** sha256 of the published `.har.gz`. */
  sha256: string;
  /** Size of the published `.har.gz`. */
  bytes: number;
  /** ISO timestamp of the recording run. */
  recordedAt: string;
};

export type RecordingManifest = {
  recordings: RecordingEntry[];
};

export const readManifest = (manifestPath: string): RecordingManifest => {
  if (!existsSync(manifestPath)) return { recordings: [] };
  return JSON.parse(readFileSync(manifestPath, "utf8")) as RecordingManifest;
};

const sha256 = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

export const sha256OfFile = (path: string) => sha256(readFileSync(path));

/** `x.har.gz` is replayed from `x.har`, unpacked next to it. */
const unpackedPath = (gzPath: string) => gzPath.replace(/\.gz$/, "");

const unpack = (gzPath: string) => {
  const target = unpackedPath(gzPath);
  if (!existsSync(target))
    writeFileSync(target, gunzipSync(readFileSync(gzPath)));
  return target;
};

/**
 * Local HAR for a recording name.
 *
 * - `E2E_RECORD=1`: `<dir>/<name>.har`, the file the recording run writes.
 * - replay: the manifest's published file, unpacked in `<dir>`, when the
 *   manifest lists the name; otherwise `<dir>/<name>.har`, so a fresh, not yet
 *   published recording can be replayed locally.
 */
export function recordingPath(
  manifestPath: string,
  dir: string,
  name: string
): string {
  const unpublished = join(dir, `${name}.har`);
  if (process.env["E2E_RECORD"] === "1") return unpublished;

  const entry = readManifest(manifestPath).recordings.find(
    (r) => r.name === name
  );
  if (entry) {
    const gzPath = join(dir, entry.file);
    if (!existsSync(gzPath)) {
      throw new Error(
        `[e2e recordings] "${name}" is listed in ${manifestPath} but ${gzPath} is missing; the "recordings" step downloads it.`
      );
    }
    return unpack(gzPath);
  }
  if (existsSync(unpublished)) return unpublished;
  throw new Error(
    `[e2e recordings] No recording "${name}": not in ${manifestPath} and no ${unpublished}. ` +
      `Record it with E2E_RECORD=1 (see the e2e project's README).`
  );
}

/**
 * Makes sure every recording the manifest lists is present in `dir` with the
 * right sha256 and unpacked, downloading missing or outdated ones from
 * `<baseUrl>/<file>`. Throws with the file name on a failed download or a hash
 * mismatch. Does nothing in record mode.
 */
export async function ensureRecordings(
  manifestPath: string,
  dir: string,
  baseUrl: string
): Promise<void> {
  if (process.env["E2E_RECORD"] === "1") return;

  const { recordings } = readManifest(manifestPath);
  if (recordings.length === 0) return;
  mkdirSync(dir, { recursive: true });

  for (const entry of recordings) {
    const target = join(dir, entry.file);
    if (!existsSync(target) || sha256OfFile(target) !== entry.sha256) {
      const url = `${baseUrl.replace(/\/$/, "")}/${entry.file}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          `[e2e recordings] Download of "${entry.name}" failed: ${response.status} ${response.statusText} for ${url}`
        );
      }
      const body = Buffer.from(await response.arrayBuffer());
      const actual = sha256(body);
      if (actual !== entry.sha256) {
        throw new Error(
          `[e2e recordings] sha256 mismatch for "${entry.name}" from ${url}: expected ${entry.sha256}, got ${actual}`
        );
      }
      writeFileSync(target, body);
      console.log(
        `[e2e recordings] downloaded ${entry.file} (${body.length} bytes)`
      );
    }
    unpack(target);
  }
}
