import { join } from "node:path";

import { ensureRecordings } from "@carma-commons/e2e";

export const RECORDINGS_BASE_URL =
  "https://assets.cismet.de/cache/e2e-recordings";

/** Pulls the recordings listed in recordings.json before the tests run. */
export default async function globalSetup() {
  await ensureRecordings(
    join(__dirname, "..", "recordings.json"),
    join(__dirname, "..", "recordings"),
    RECORDINGS_BASE_URL
  );
}
