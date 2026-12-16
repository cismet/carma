# e2e-geoportal

Playwright tests for the geoportal. Playwright starts its own dev server on port 4222 (`playwright.config.ts`), so a dev server on 4200 does not get in the way.

```bash
npx nx e2e e2e-geoportal --grep="smoke/" --skip-nx-cache
```

## Replay tests (`src/e2e/replay/`)

The specs under `replay/` see a real map without talking to any external service. Every request to a host other than localhost is answered from a recording made once against the real services. The map is read through `window.__carmaMap`, which `LibreMap` sets on the dev server.

```bash
npx nx e2e e2e-geoportal --grep="replay/" --skip-nx-cache
```

The helpers live in `@carma-commons/e2e`: `useRecordedNetwork` (record/replay), `waitForMapIdle`, `getMapState`, `countRenderedFeatures`, `ensureRecordings`.

### Where the recordings are

- One recording per test, a HAR file with the response bodies embedded.
- Published gzipped on `https://assets.cismet.de/cache/e2e-recordings/<app>-<name>-<sha256, first 12>.har.gz`. File names carry the hash and are never overwritten, so older commits keep finding their recording.
- `recordings.json` (committed) lists name, file, sha256, size and recording date. `src/global-setup.ts` downloads every listed file into `recordings/` (git-ignored) before the tests run and checks its sha256.
- A recording that is not published yet is replayed from `recordings/<name>.har`.

### What a failing replay test tells you

- **"Requests without a recording (aborted, not sent)"** followed by URLs: the app asked for something the recording does not hold. Either the app now requests different data (new layer, changed URL, changed parameter), or a recording is stale. Requests are never sent to the network in a replay run. If the change is intended, re-record.
- **Screenshot differs:** the map looks different. The diff image is in `test-results/`. If the change is intended, update the baseline with `--update-snapshots`.
- **Timeout in `waitForMapIdle`:** the map never finished loading, e.g. a source whose tiles never arrive.

Screenshot baselines are per platform. Only darwin baselines exist so far, and they are git-ignored until Linux baselines for CI are produced.

### Re-recording and publishing

Re-record only when a service or the app's configuration changed on purpose. Recording hits the real services.

```bash
# 1. record (writes recordings/<name>.har for every replay test)
E2E_RECORD=1 npx nx e2e e2e-geoportal --grep="replay/" --skip-nx-cache

# 2. replay against the fresh recording, write the baselines if the map changed
npx nx e2e e2e-geoportal --grep="replay/" --skip-nx-cache --update-snapshots

# 3. gzip, hash, update recordings.json, print the scp line (does not upload)
node libraries/commons/e2e/scripts/publish-recording.mjs e2e/geoportal/geoportal default-view-start
node libraries/commons/e2e/scripts/publish-recording.mjs e2e/geoportal/geoportal default-view-deeplink
```

assets.cismet.de is public. Before uploading, check the HAR for `authorization`, `cookie` and `set-cookie` headers, token or key query parameters and responses from services that are not open. Then upload with the printed `scp` line and commit `recordings.json`. Commit the manifest only after the upload, otherwise a fresh checkout cannot find the files.

Analytics (`wupptomo.cismet.de`) is aborted in both modes and never recorded.

### Node 26

Playwright 1.50's bundled zip reader stalls on larger entries under Node 26. That is why recordings are plain `.har` files and not Playwright's `.zip` HAR variant. The same bug leaves `trace.zip` truncated (`--trace=on` makes the test time out in teardown) and can hang `npx playwright install` while unpacking a browser. Under Node 20/22 (CI uses 20) all three work.
