import { join } from "node:path";

import { ensureRecordings } from "@carma-commons/e2e";
import { test as setup } from "@playwright/test";

const RECORDINGS_BASE_URL = "https://assets.cismet.de/cache/e2e-recordings";

/**
 * Pulls the recordings listed in recordings.json. A project of its own that
 * the replay specs depend on, not a globalSetup: a run without replay specs
 * (the smoke test in front of every deployment) then downloads nothing and
 * does not need assets.cismet.de.
 */
setup("download the recordings", async () => {
  setup.setTimeout(300_000);
  await ensureRecordings(
    join(__dirname, "..", "recordings.json"),
    join(__dirname, "..", "recordings"),
    RECORDINGS_BASE_URL
  );
});
