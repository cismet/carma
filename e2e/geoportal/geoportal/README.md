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

The replay specs run in their own browser project, `chrome-software` (`softwareChromeProject` from `@carma-commons/e2e`): WebGL is always drawn in software, also on a machine with a GPU, so a screenshot comes from the same renderer everywhere. All other specs stay in the `chrome` project. Software drawing is slow: a frame of the vector Stadtplan at city zoom takes seconds, which is why the screenshot comparisons get 30 s.

### Where the recordings are

- One recording per test, a HAR file with the response bodies embedded.
- Published gzipped on `https://assets.cismet.de/cache/e2e-recordings/<app>-<name>-<sha256, first 12>.har.gz`. File names carry the hash and are never overwritten, so older commits keep finding their recording.
- `recordings.json` (committed) lists name, file, sha256, size and recording date. `src/recordings.setup.ts` downloads every listed file into `recordings/` (git-ignored) before the replay tests run and checks its sha256. It is a Playwright project that only the replay specs depend on, so a run without them, such as the smoke test in CI, downloads nothing.
- A name that `recordings.json` does not list yet is replayed from `recordings/<name>.har`. Once it is listed, replay always takes the listed file, also right after a new recording run.

### What a failing replay test tells you

- **"Requests without a recording (aborted, not sent)"** followed by URLs: the app asked for something the recording does not hold. Either the app now requests different data (new layer, changed URL, changed parameter), or a recording is stale. Requests are never sent to the network in a replay run. If the change is intended, re-record.
- **Screenshot differs:** the map looks different. The diff image is in `test-results/`. If the change is intended, update the baseline (see "In CI").
- **Timeout in `waitForMapIdle`:** the map never finished loading, e.g. a source whose tiles never arrive.

Screenshot baselines are per browser project and platform (`<name>-chrome-software-linux.png`). The Linux ones are committed, CI compares against them. The darwin ones are git-ignored: on a Mac the first run writes them and fails, the second compares.

### In CI

`replayTestPr` in `.github/workflows/pr-checks.yml` runs these specs on every PR that affects `e2e-geoportal`: the app, a library it uses, or the specs themselves. It uses the Chromium that Playwright pins (no `PW_CHANNEL`) on a fixed Ubuntu version, because the screenshots depend on browser and fonts. The runners have no GPU and draw a frame about four times slower than a developer machine, so every time limit of these specs goes through `softwareTimeout`, and the job splits the tests into three parallel parts. On failure the run has an artifact `replay-results-e2e-geoportal-<part>` with the screenshots and their differences.

When a PR changes the map on purpose, the Linux baselines have to come from CI, a Mac draws different text:

```bash
gh workflow run manual-tests.yml --ref <branch> -f project-name=geoportal -f replay=true -f update-snapshots=true
gh run download <run id> -n replay-snapshots-e2e-geoportal -D e2e
```

Look at the new pictures, then commit them.

### Re-recording and publishing

Re-record only when a service or the app's configuration changed on purpose. Recording hits the real services.

```bash
# 1. record (writes recordings/<name>.har for every replay test)
E2E_RECORD=1 npx nx e2e e2e-geoportal --grep="replay/" --skip-nx-cache

# 2. take cookie and credential headers out, gzip, hash, update recordings.json,
#    print the scp line (does not upload)
node libraries/commons/e2e/scripts/publish-recording.mjs e2e/geoportal/geoportal default-view-start
node libraries/commons/e2e/scripts/publish-recording.mjs e2e/geoportal/geoportal default-view-deeplink

# 3. replay against the new files, write the baselines if the map changed
npx nx e2e e2e-geoportal --grep="replay/" --skip-nx-cache --update-snapshots=changed
```

Step 2 comes before step 3: replay takes the file `recordings.json` lists, so without it a re-recorded name is still replayed from its old file.

assets.cismet.de is public. The publish script removes `set-cookie`, `cookie` and `authorization` headers (servers hand cookies to anonymous visitors too, e.g. the load balancer of `sgx.geodatenzentrum.de`). Before uploading, still check the HAR for token or key query parameters and responses from services that are not open. Then upload with the printed `scp` line and commit `recordings.json`. Commit the manifest only after the upload, otherwise a fresh checkout cannot find the files.

Analytics (`wupptomo.cismet.de`) is aborted in both modes and never recorded. So are the preview pictures on the cards of the layer catalogue (`CARD_PICTURES` in `replay/catalogue.ts`): which of them load depends on the speed of the machine. These tests do not notice a broken card picture.

### Node 26

Playwright 1.50's bundled zip reader stalls on larger entries under Node 26. That is why recordings are plain `.har` files and not Playwright's `.zip` HAR variant. The same bug leaves `trace.zip` truncated (`--trace=on` makes the test time out in teardown) and can hang `npx playwright install` while unpacking a browser. Under Node 20/22 (CI uses 20) all three work.
