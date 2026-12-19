# Standalone Three.js shadow reference

Stories: top-level **Shadows / Sun Disc** and **Shadows / Corridors** in
`playgrounds/stories`. Entry: `?path=/story/shadows-sun-disc--reference`.

**Corridors** mounts the addon's `ShadowTiledScene` directly, with resident fixture
geometry, liftable columns and an opt-in camera tour.
It no longer bypasses receiver publication through the old observer atlas.
See [current story validation and defaults](./STORY_VALIDATION.md) and
[historical tiled implementation/rollout limits](./TILED_SHADOW_PAGES.md).

The renderer-only entry exports the production `ShadowController` and a small
DOM host for reference fixtures. The host uses the same `buildSharedSceneAccumulator`
as Geoportal through `@carma-mapping/engines/three/primitives/rendering`.
There is no MapLibre map, terrain loader, duplicate solar sampler, or camera jitter.
Scene fixtures use fixed white direct light and hemispherical fill to isolate
shadow geometry; this is not an astronomical/time-of-day lighting calibration.

The production sampler currently assumes a uniform-radiance 0.53-degree solar
disc. Wavelength-dependent limb darkening is not implemented: this is a geometric
sun-shadow reference, not a calibrated spectral solar-radiance model. The
[Hošek/Wilkie solar-radiance model](https://cgg.mff.cuni.cz/projects/SkylightModelling/)
describes why radiance is not uniform across the physical disc. Limb darkening
changes the penumbra profile, not a fully blocked umbra; sky/indirect illumination
must remain a separate light contribution.

The default keeps scene samples in linear FP16 and their progressive average in
FP32. Repeated FP16 or 8-bit averages can accumulate rounding error as sample
count grows. AgX, output encoding and static dithering happen only at display.
The current addon profiles use `DEFAULT_SHADOW_SUN_DISC_SAMPLES` (64 directions);
increasing depth-map resolution alone cannot remove angular-sampling bands.
Higher counts up to 8192 remain explicit reference options; see
[whole-scene quality policy and measurements](../QUALITY_PROFILES.md).

## Controls

Object/receiver separation, object shape (including thin occluders), solar
elevation, detail camera, exposure and direct-light intensity are independent
controls. The scene runs only until convergence or another explicit change.

Both Storybook and the Geoportal advanced shadow UI expose RGB buffer format,
sun sample count and geometry MSAA. Full32F disables MSAA because its renderbuffer
support is not portable. The hybrid retains FP16 MSAA with an FP32 average.
The optional ground-texel fit adjusts the light frustum and rectangular depth
target within the same texel budget; the status reports actual dimensions,
ground texels and residual anisotropy when hardware or fidelity limits prevent
isotropy. The conservative offscreen-caster guard is retained.

Retained library experiments with R8 / R16F / R32F and hybrid R16F→R32F render **solar
visibility**, using Three's own shadow query chunks. They are not a monochrome
replacement for Geoportal's RGB/material/atmosphere compositor. Their reference
comparison measures visibility, while RGB comparisons measure linear radiance.
They are deliberately absent from these addon-parity stories, together with
cached RGB and scalar-only banding controls. The Float32 precision story replaces
the previous Cached Lighting story; the experimental implementation is preserved.

## Benchmark interpretation

The opt-in benchmark uses disjoint-checked GPU timer queries, with synchronous
readback wall time as an explicitly labelled fallback. It excludes warm-up,
interleaves five repetitions, yields between four-sample batches, and restores
the full reference afterwards. Context loss and GL errors invalidate results.
Aborting the fixture releases pending queries and frame waits even in a hidden
tab; query deadlines do not depend on animation frames. Float readback and same-sample-count Full32F reference
generation are excluded from timings. Set MSAA0 for a precision-only comparison;
the hybrid and Full32F use identical Nearest filtering. An error of zero against
Full32F proves buffer agreement, not convergence to a continuous solar integral.

`one-percent-color` and `cached-shadow-map` are deliberately incorrect diagnostic
frames, **not adaptive rendering modes**. They isolate upper bounds on savings
from skipping colour shading or directional depth-map updates respectively.
They must not be selected by Geoportal. No edge-only sampler or WebGPU backend
is enabled by this demo.

WebGPU parity requires a common node/TSL material path plus WebGL2 fallback;
the current GLSL materials and shared MapLibre WebGL textures are not a drop-in
fit for `WebGPURenderer`. Do not silently claim fallback or select a backend
based only on `navigator.gpu` presence.

## Cached RGB plus scalar visibility experiment

The retained (not currently exposed as a story) experiment opts into an R buffer
with `cachedLighting`. Two
central-sun RGB targets store the unshadowed and indirect-only scene. The shared
accumulator then combines their linear colors as
`indirect + meanVisibility * (unshadowed - indirect)` before tone mapping.
No lookup table is necessary. The cache is rebuilt on explicit scene/camera/
lighting changes, not once per sun sample. Point-sun previews use full RGB.

Its benchmark interleaves this real method with full RGB sun integration and
includes the two cache captures plus final composition in each measurement.
Image error is measured against the full RGB integral, not merely an R32F mask.
This is currently **experimental, opaque-scene and approximate**: normal/light
angle, specular response, normal maps and transmitted light need not be static
across solar directions. A zero mask-buffer error would not validate this model.

For Geoportal's Lambert terrain, a stronger exact factorization is possible:
accumulate `mean(visibility * max(dot(normal, lightDirection), 0))`, then apply
the cached diffuse RGB coefficient and add indirect light. Do not divide by a
central cosine at grazing angles. PBR buildings and the photogrammetric mesh
(which uses its own shading-normal policy) require their existing RGB response
or a separately validated model; the experiment is not enabled for them.

## Penumbra banding regression

`measureBanding` measures the **plate + R-buffer** fixture after convergence,
before RGB composition, tone mapping or output dither. It does not run in
Geoportal and its readback is excluded from GPU timings. Nine parallel receiver
profiles sample one physical drawing-buffer pixel per step, away from corners.
The straight-edge reference is the circular-segment CDF of the current uniform
0.53-degree disc (small-angle approximation), using the plate's top face.

The metric averages the parallel profiles, registers their 50% crossing by
translation only, and measures residual contour contrast at spans 2/4/8/16/32
pixels: `abs(error[i] - (error[i-span] + error[i+span]) / 2)`. Cropped reference
windows are excluded. Report the worst-scale p95 and maximum in **1/255 solar
visibility units**, not final sRGB levels or perceptual JNDs. Our explicit
engineering gate is p95 <= 0.5, max <= 1, and 10–90% penumbra width error <= 5%.
Width is never fitted; a broad blur cannot pass by removing the contours.
The raw profile RMS and center offset remain separate diagnostics: a banding
pass does not validate position accuracy, material factorization or solar
limb darkening. Existing depth/normal bias displaces the marked fixture's
edge by about 69 drawing-buffer pixels; this gate does not conceal that as
photometric/geometry agreement.

This is a fixture-specific full-reference test, **not CAMBI**. For perceptual
banding assessment of arbitrary final images see
[CAMBI](https://arxiv.org/abs/2102.00079); that no-reference video metric does
not by itself check physically correct penumbra width.

The marked 25 m / 15-degree case at 1304x1520 needs **4096 samples plus
shadow-raster phase sampling** to pass among the tested power-of-two counts:
p95 0.274, max 0.400, width error -0.132%. At 2048 the p95 is 0.551 (fail).
8192 without raster phases still fails at p95 1.033; with phases it reaches
0.168. Both the angular discretization and shadow-texel lattice matter.

The production controller now shifts only its orthographic shadow projection
window within half a shadow texel, using deterministic, antithetic R2 phases.
Light direction, visible camera, terrain and solar extent do not move.
The existing fit/filter guard covers that offset. Restoring the disc center or
switching to point sun restores the exact base frustum. This introduces no
additional render pass and no fixed post-blur; it supersamples the finite
shadow-map raster, following the principle of
[light-space projection jitter](https://diglib.eg.org/items/fa2cbbd4-c5e3-445f-9ce6-1ac1cf6d2bff).

The 4096-sample cached RGB result also retains a measured speed advantage:
2.879 vs 6.173 seconds summed GPU work, median of five interleaved runs,
including cache capture and final composition. Queries bracket 16-round
batches for high-count tests, four for <=512. These are not frame times.
Those historical precision measurements are not current preview defaults.
Detail stories now use 128 directions and the ordinary reference uses 64;
1024–8192 remain explicit slow reference options, not automatic preview quality.

Hammersley/concentric and stratified/concentric disc alternatives did not beat
the existing Vogel sequence over 32 edge orientations at 512/2048 samples.
They remain reproducible diagnostic scripts in the worktree's *unpublished validation artifact*, not
alternate production samplers. No edge-only classifier is inferred from this.

## Mobile shadow baseline

**ID / date / status:** MOBILE-SHADOW-BASELINE / 2026-09-20, amended 2026-09-22, 2026-12-01 and 2026-12-02 (64 segments, tablet requests, tablet geometry budget, tablet workers and pieces, phone pieces, smaller plan after an edge refusal) / implemented; physical-device acceptance pending.

**Context and constraints:** a reported iPhone 16e crash exposed that device-specific shadow texture limits did not bound terrain geometry, in-flight requests or full-resolution map captures. A Chromium iPhone-class emulation (390×844 CSS pixels, DPR 3, iPhone UA, 4× CPU throttle) with raster terrain and shadows, without Mesh2024, reached approximately 2.37 GB reported JS heap and 661 MB live buffer allocations. Instrumented texture/renderbuffer allocations were approximately 510 MB. These are one diagnostic run, not iOS memory limits or total process/GPU residency; the instrumentation excludes driver overhead, mipmaps, WebGL1 and implicit multisample attachments.

**Decision:** classify phones from iPhone/iPod/Android-Mobile UA or UA-CH mobile, and tablets from iPad/Android or touch-capable MacIntel (iPad desktop UA). Never infer a phone from a narrow desktop window. Mobile shadow scenes use direct shadows, mono SDR with no MSAA/soft-sun accumulation, a 1024-pixel phone / 2048-pixel tablet depth-map ceiling, and the native map pixel ratio. Shadow startup, quality changes and disposal must not change MapLibre DPR; the former 1.5 cap and restoration were removed on 2026-09-22 at the user's request. Limit terrain to 64 segments (128 until 2026-12-01, see amendment below), 32 selected tiles (48 until 2026-12-01 on tablets and until 2026-12-02 on phones, see amendments below), 64 cached meshes, 32 MiB cached geometry on phones and 48 MiB on tablets (32 until 2026-12-01, see amendment below), 16 MiB decoded raster cache and two requests on phones, twelve on tablets with at least six terrain workers (two requests until 2026-12-01, then six; see amendments below). Retain the existing quadtree/parent coverage and Terrarium source; lower terrain detail is intentional in this baseline. The source's stricter configured ceilings remain respected. Mesh residency requests are capped at 96 MiB. Visible/pinned tiles and external engine allocations mean these cache ceilings are not a guarantee on total memory.

**Alternatives:** checking only maximum texture size was insufficient; identifying an exact iPhone model or probing free VRAM is not reliable browser capability detection. Disabling all shadows would remove the requested feature. Preserve desktop settings and prevent persisted mobile HDR/tiled/soft-sun preferences from bypassing admission.

**Evidence:** the original 2026-09-20 static build, including the former 1.5 DPR cap, observed approximately 186 MB JS heap and 26 MB live geometry buffers in a fresh context with the same emulated view; texture/renderbuffer allocations remained substantial (about 461 MB at the first sample). Toggle and 09:00/15:00 changes showed no context loss. These are diagnostic observations, not a controlled repeated performance benchmark. The real worker test verifies 16,641 versus 264,196 height attributes while preserving the default native path. 191 focused tests passed. Focused tests cover phone/tablet/touch-desktop classification, constrained startup and terrain replacement, preservation of native pixel ratio through startup and disposal, persisted expensive render preferences, and existing desktop rendering. Static preview and emulated visual/memory checks are recorded in the local benchmark evidence. A simulator cannot establish the real phone's process-kill threshold; no physical-device crash-free claim is made. The older memory measurements do not validate the native-DPR amendment; mobile memory/stability acceptance needs a fresh run. The amended shadow lifecycle suite passes 57 tests, including unchanged desktop HQ and native mobile DPR.

**Amendment 2026-12-01 (64 segments):** on an iPad (PR #871 preview) the shadow of the Toelleturm started far from its foot. A 128-segment terrain piece retains about 2.5 MB, so the 32 MiB grant held about twelve, while a pitched z18 view selects about 40. The admission refused every child family and the published cut stayed at the four level-9 base tiles (about 380 m per cell): at the tower the shadow receiver lay 14 m below the LoD2 base (318.7 m against 332.6 m), which moves the shadow start about 88 m at a 9 degree sun. With 64 segments (4,225 vertices, about 0.7 MB per piece) the same tablet emulation publishes about 41 pieces from level 9 to 16 within 32 MiB, and the receiver matches the source raster within 0.3 m at the tower, in the Elberfeld valley and on the Nützenberg slope. The grant is unchanged.

**Amendment 2026-12-01 (tablet requests):** tablets keep six terrain pieces in flight, phones two. In a Chromium run with an iPad user agent at the Toelleturm (z18, pitch 60, 900 m shadow), the shadow ground built about five pieces a second and stood correct after 15.2 to 15.7 s. Two limits paced it together: the terrain worker pool dropped from two workers to one on the first delayed main-thread tick during startup, and two request slots. Six slots alone changed nothing while one worker did all decoding and projection; two workers alone (the worker-scaling floor of the same date) gained about 1 s (14.3 s); both together brought the correct ground to 10.1 to 10.4 s and the spinner off at 10.8 to 11.0 s in three runs. The test browser served the tiles from its cache. Memory and stability on a physical iPad are not checked yet.

**Amendment 2026-12-01 (tablet geometry budget):** on Thorsten's iPad (landscape) and in a Chromium iPad emulation in portrait (1024×1366), the Toelleturm shadow started far from its foot again with the spinner off. A 64-segment piece retains 0.6 to 0.7 MB plus about 0.1 MB of edge shell, so the 48 selected pieces need 36 to 38 MiB. In portrait all 46 pieces were built (27.2 MiB), then joining their edges found no room left in 32 MiB; the whole new cut was discarded, the four level-9 base pieces stayed (receiver 291.2 m against 332.8 m at the tower), and no retry followed because no memory was released. Landscape fit with 1.3 MiB to spare in the emulation, not on the device. Tablets now get 48 MiB: the emulation publishes the full cut in portrait (46 pieces, 38.7 MiB, correct ground at 11.4 s) and landscape (48 pieces, 40.4 MiB, 9.4 s) without a refusal. Phones keep 32 MiB. A cut that still does not fit should re-plan with fewer pieces instead of keeping the base; that is not built yet.

**Amendment 2026-12-01 (tablet workers and pieces):** each 64-segment piece needs about 185 ms of worker time (decode 42 ms, flat projection 36 ms, globe projection 44 ms in about 1.5 tasks, edges 38 ms); main-thread long tasks were negligible. In a Chromium tablet emulation (1366×1024, DPR 1, tiles from the browser cache) at the Toelleturm, measured from switching shadows on, two workers were saturated: correct ground after 4.3 to 4.75 s, spinner off after 5.5 to 5.9 s. Tablets now hold at least six terrain workers for the life of the shadow ground (bounded by the pool maximum, ignored while the page is hidden) and keep twelve pieces in flight: correct ground after 3.16, 3.69 and 2.59 s, spinner off after 4.09, 4.56 and 3.46 s. Twenty-four pieces in flight were slower again (3.34 / 4.21 s). Tablets also select 32 pieces instead of 48, since every piece costs the same worker time wherever it lies: correct ground after 2.78, 3.02 and 2.92 s, spinner off after 3.04, 3.29 and 3.20 s, 23.1 MiB resident, receiver 332.7 m at the tower, nothing refused. The middle distance (about 1 to 3 km out) is coarser: level-14 pieces dropped from 14 to 3. Phones keep 48 pieces, two requests and the normal worker scaling. Not yet checked on a physical iPad.

**Amendment 2026-12-02 (phone pieces):** in a Chromium iPhone emulation (iPhone user agent, 390×844, DPR 3, touch) at the Toelleturm, phones showed the failure tablets had before their 48 MiB grant: the shadow ground built up to about 24 MiB, joining the edges of the full cut found no room left in 32 MiB, the whole new cut was discarded and the four level-9 base pieces stayed (receiver 291.2 m against 332.8 m at the tower) for the rest of the 34 s run. Phones now select 32 pieces like tablets and keep the 32 MiB grant: correct ground 5.2 to 5.3 s after switching shadows on in a freshly loaded page (three runs), 32 pieces, 27.3 MiB resident, nothing refused. Phones keep two requests and the normal worker scaling. On a physical iPhone (2026-12-02, shadows switched on after the page had loaded) the ground came up correct and stayed.

**Amendment 2026-12-02 (smaller plan after an edge refusal):** a cut whose edges find no room at publication is no longer thrown away for good. The shadow ground plans again with a quarter fewer pieces (32, 24, 18, ...), keeps the built pieces that the smaller plan reuses and drops the rest; the smaller budget stays while the shadow ground lives. Only at 8 pieces does it keep the previous coarse cut as before. In the iPhone emulation with the grant forced down to 22 MiB, the edges of the 32-piece cut were refused after 5.1 s, the 24-piece plan stood correct at 5.7 s (receiver 332.7 m at the tower) and stayed, 20.6 MiB resident. This exposed an older fault in footprint completion: a new plan made while the coarse base is showing requested the missing level-10 sibling of the tower area although its own finer pieces (levels 11 to 15) already lay inside it, and once built that sibling replaced them (receiver 321.3 m). Completion now skips a quadrant that the plan already fills with finer pieces. A refusal while pieces are still being built (at an 18 MiB grant) is not covered: the coarse base stays there.

**Revisit when:** on-device traces identify another allocation owner, or a measured safe working set supports better mobile quality. Keep per-allocation limits separate from true device-memory measurements.


## Desktop quality isolation

**ID / date / status:** DESKTOP-SHADOW-HQ / 2026-09-21 / implemented; focused runtime regression verified.

**Context and constraints:** The mobile work included a global 4-million-pixel
accumulation ceiling and a 256 MiB format/MSAA-aware budget. With HDR and 4x MSAA,
that admitted only 1,597,830 pixels, silently disabling soft accumulation on
ordinary HiDPI desktop viewports. Desktop quality must preserve the pre-mobile
rendering contract; mobile admission must remain bounded.

**Decision:** Restore the desktop accumulation pixel budget to unbounded and
skip the mobile byte ceiling for that budget. Keep the existing 4096 desktop
shadow-depth cap, actual hardware limits and allocation-failure handling. Desktop
DPR, native terrain geometry, 64-sample default soft sun and explicit HDR/MSAA/
sample choices remain unchanged. Phone/tablet limits and forced direct shadows
remain in place. The device classifier does not use window width; Windows touch
laptops remain desktops, while iPadOS desktop-style UA is recognized separately.

**Alternatives:** A global byte budget with a direct-shadow fallback fails the
desktop HQ contract. Downsampling the entire scene would also soften map labels
and is not introduced. This change restores the previous desktop allocation
policy; it does not detect free VRAM or establish a universal memory guarantee.

**Evidence:** New 4K/HDR controller and resource-budget regressions fail before
the correction. Afterwards all 84 tests in device-profile, initial-state,
resource-limits and shadow-scene suites pass. They exercise desktop startup and
quality/terrain updates, native pixel ratio, narrow Mac/Windows/Linux clients,
and unchanged mobile limits. These are policy/runtime-fixture checks, not a
physical 4K GPU benchmark.

**Revisit when:** A device-specific desktop capability or explicit quality policy
can reduce allocations without silently replacing requested soft shadows.
