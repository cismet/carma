import {
  TERRAIN_WORKER_CONTROL_KIND,
  TERRAIN_WORKER_TASK_KIND,
} from "../../core/terrain-worker-protocol";
import type {
  TerrainWorkerTask,
  TerrainWorkerResult,
} from "./terrain-worker-task";
import {
  createTerrainWorkerScaling,
  getTerrainTaskWork,
} from "./terrain-worker-scaling";

type Job = {
  task: TerrainWorkerTask;
  startedAt?: number;
  resolve: (result: TerrainWorkerResult) => void;
  reject: (reason: unknown) => void;
  signal?: AbortSignal;
};
type Slot = {
  worker: Worker;
  warmed?: boolean;
  job?: Job;
  timer?: ReturnType<typeof setTimeout>;
};
const slots: Slot[] = [];
const queue: Job[] = [];
let scaling: ReturnType<typeof createTerrainWorkerScaling> | undefined;
/** Minimum pool sizes held by visible terrain consumers. */
const workerFloors = new Map<symbol, number>();
let pumping = false;
let disposalError: Error | undefined;
let dispatchYieldTimer: ReturnType<typeof setTimeout> | undefined;
const MAX_DISPATCH_BATCH_MS = 2;
const isOptionalCacheTask = (task: TerrainWorkerTask) =>
  task.kind === TERRAIN_WORKER_TASK_KIND.READ_CACHE ||
  task.kind === TERRAIN_WORKER_TASK_KIND.WRITE_CACHE ||
  task.kind === TERRAIN_WORKER_TASK_KIND.READ_HEIGHT_METADATA ||
  task.kind === TERRAIN_WORKER_TASK_KIND.WRITE_HEIGHT_METADATA ||
  task.kind === TERRAIN_WORKER_TASK_KIND.CACHE_COST ||
  task.kind === TERRAIN_WORKER_TASK_KIND.PROTECT_CACHE ||
  task.kind === TERRAIN_WORKER_TASK_KIND.MARK_CACHE_USED ||
  task.kind === TERRAIN_WORKER_TASK_KIND.CALIBRATE_CACHE;

const updateLoad = () => {
  if (disposalError) return;
  const running = slots.filter((slot) => slot.job);
  scaling?.setLoad(
    running.length,
    queue.length,
    running.every((slot) => slot.warmed)
  );
};
// Finish an already decoded tile before decoding the rest of a network burst.
// FIFO within each priority; running terrain conversion is not interrupted. A ready cut's
// stitch must precede further decodes, otherwise a download burst postpones
// progressive publication until nearly the entire selection has been converted.
const TASK_PRIORITY = {
  [TERRAIN_WORKER_TASK_KIND.READ_CACHE]: 0,
  [TERRAIN_WORKER_TASK_KIND.READ_HEIGHT_METADATA]: 0,
  [TERRAIN_WORKER_TASK_KIND.WRITE_HEIGHT_METADATA]: 5,
  [TERRAIN_WORKER_TASK_KIND.SELECT]: 0,
  [TERRAIN_WORKER_TASK_KIND.PARTITION]: 0,
  [TERRAIN_WORKER_TASK_KIND.PROJECT]: 1,
  [TERRAIN_WORKER_TASK_KIND.PROJECT_ECEF]: 1,
  [TERRAIN_WORKER_TASK_KIND.STITCH]: 2,
  [TERRAIN_WORKER_TASK_KIND.DECODE]: 3,
  [TERRAIN_WORKER_TASK_KIND.REMESH]: 3,
  [TERRAIN_WORKER_TASK_KIND.CACHE_COST]: 4,
  [TERRAIN_WORKER_TASK_KIND.PROTECT_CACHE]: 5,
  [TERRAIN_WORKER_TASK_KIND.MARK_CACHE_USED]: 5,
  [TERRAIN_WORKER_TASK_KIND.WRITE_CACHE]: 5,
  [TERRAIN_WORKER_TASK_KIND.CALIBRATE_CACHE]: 6,
} as const;
const taskPriority = (task: TerrainWorkerTask) =>
  task.kind === TERRAIN_WORKER_TASK_KIND.PROJECT_ECEF && task.background
    ? 4
    : TASK_PRIORITY[task.kind];

const removeSlot = (slot: Slot) => {
  const index = slots.indexOf(slot);
  if (index === -1) return;
  clearTimeout(slot.timer);
  slot.timer = undefined;
  slot.worker.onmessage = null;
  slot.worker.onerror = null;
  slot.worker.onmessageerror = null;
  slot.worker.terminate();
  slot.job = undefined;
  slots.splice(index, 1);
  updateLoad();
};

export const disposeTerrainWorkerPool = () => {
  if (disposalError) return;
  disposalError = new Error("Terrain worker pool was disposed");
  clearTimeout(dispatchYieldTimer);
  dispatchYieldTimer = undefined;
  scaling?.dispose();
  scaling = undefined;
  for (const job of queue.splice(0)) job.reject(disposalError);
  for (const slot of [...slots]) {
    slot.job?.reject(disposalError);
    removeSlot(slot);
  }
};

// A held floor overrides the throughput controller only upwards and only for
// a visible page, bounded by the controller's probe limit (one hardware thread
// stays free). Above the floor the pool cannot be measured, because the
// controller compares saturated windows at its own concurrency.
const resolvePoolSize = (
  monitor: ReturnType<typeof createTerrainWorkerScaling>
): number => {
  const hidden = typeof document !== "undefined" && document.hidden;
  if (hidden || workerFloors.size === 0) return monitor.concurrency;
  const floor = Math.min(
    Math.max(...workerFloors.values()),
    monitor.state.maximum
  );
  return Math.max(monitor.concurrency, floor);
};

/**
 * Keep at least `count` terrain workers while held. On tablets the controller
 * starts at two workers and drops back to them on every late main-thread tick,
 * while each shadow ground piece needs about 185 ms of worker time.
 */
export const holdTerrainWorkerFloor = (count: number): (() => void) => {
  const key = Symbol("terrain-worker-floor");
  workerFloors.set(key, Math.max(1, Math.floor(count)));
  return () => {
    if (workerFloors.delete(key)) pump();
  };
};

const pump = () => {
  if (pumping || disposalError || dispatchYieldTimer !== undefined) return;
  pumping = true;
  let preemptedCacheWorker = false;
  const batchStartedAt = performance.now();
  try {
    scaling ??= createTerrainWorkerScaling(() => pump());
    const poolSize = resolvePoolSize(scaling);
    for (const slot of [...slots]) {
      if (slots.length > poolSize && !slot.job) removeSlot(slot);
    }
    while (queue.length) {
      let next = queue[0];
      if (next.signal?.aborted) {
        queue.shift();
        next.reject(next.signal.reason);
        continue;
      }
      const running = slots.filter((candidate) => candidate.job);
      if (running.length >= poolSize) {
        const foregroundIndex = queue.findIndex(
          (job) => !isOptionalCacheTask(job.task)
        );
        // A cache miss may precede a slow download. When that source finally
        // needs conversion, no further read deadline exists to free hung IDB
        // workers. Sacrifice at most one optional cache offer per pump, even
        // when another worker is computing terrain. Calibration is optional: a
        // cooperative abort alone cannot release a hung native storage call.
        // Worker termination aborts uncommitted IDB transactions/releases locks;
        // ordinary terrain work is never killed by this scheduling decision.
        if (
          preemptedCacheWorker ||
          foregroundIndex === -1 ||
          !running.some((slot) => isOptionalCacheTask(slot.job!.task))
        )
          return;
        const victim = running
          .filter((slot) => isOptionalCacheTask(slot.job!.task))
          .sort(
            (a, b) => taskPriority(b.job!.task) - taskPriority(a.job!.task)
          )[0];
        preemptedCacheWorker = true;
        victim.job!.reject(
          new DOMException("Cache yielded to visible terrain", "AbortError")
        );
        removeSlot(victim);
        // A queued cache read has equal priority to selection; the reclaimed
        // slot must go to the actual foreground work that justified preemption.
        next = queue.splice(foregroundIndex, 1)[0];
        queue.unshift(next);
      }
      let slot = slots.find((candidate) => !candidate.job);
      if (!slot && slots.length < poolSize) {
        try {
          slot = {
            worker: new Worker(
              new URL("./terrain.worker.ts", import.meta.url),
              {
                type: "module",
                name: "shadow-terrain",
              }
            ),
          };
          slots.push(slot);
        } catch (error) {
          if (slots.length > 0) {
            // Capacity exhaustion is not a failure of the queued jobs. Let
            // healthy workers drain them and defer another capacity probe.
            scaling.capacityFailed(slots.length);
            return;
          }
          queue.shift();
          next.reject(error);
          continue;
        }
      }
      if (!slot) return;
      const active = slot;
      clearTimeout(active.timer);
      active.job = queue.shift()!;
      const fail = (error: unknown) => {
        if (disposalError || !slots.includes(active)) return;
        scaling?.complete(
          active.job?.task.kind ?? "error",
          0,
          false,
          performance.now()
        );
        active.job?.reject(error);
        removeSlot(active);
        pump();
      };
      active.worker.onerror = (event) =>
        fail(
          new Error(
            `${event.message || "Terrain worker failed"}${
              event.filename
                ? ` (${event.filename}:${event.lineno}:${event.colno})`
                : ""
            }`
          )
        );
      active.worker.onmessageerror = () =>
        fail(new Error("Terrain worker message could not be decoded"));
      active.worker.onmessage = (
        event: MessageEvent<{ result?: TerrainWorkerResult; error?: string }>
      ) => {
        if (disposalError || !active.job || !slots.includes(active)) return;
        clearTimeout(active.timer);
        const job = active.job;
        // Count only useful results, excluding cancelled work and each new
        // worker's first task (module/WASM warm-up). Never terminate running work
        // solely to shrink the pool; replacement capacity is gated in pump().
        const successful =
          !job.signal?.aborted && !!event.data.result && !!active.warmed;
        // Clear the job before a controller callback may dispatch another task.
        active.job = undefined;
        active.warmed = true;
        scaling?.complete(
          job.task.kind,
          getTerrainTaskWork(job.task),
          successful,
          job.startedAt ?? performance.now()
        );
        if (job.signal?.aborted) job.reject(job.signal.reason);
        else if (event.data.result) job.resolve(event.data.result);
        else
          job.reject(
            new Error(event.data.error ?? "Terrain worker returned no result")
          );
        if (!active.job && slots.includes(active))
          active.timer = setTimeout(() => removeSlot(active), 30_000);
        pump();
      };
      active.timer = setTimeout(
        () => fail(new Error("Terrain worker timed out")),
        60_000
      );
      try {
        // Source tiles stay owned by the source cache. Inputs are cloned; worker
        // results transfer their backing buffers without a second geometry copy.
        active.job.startedAt = performance.now();
        const task = active.job.task;
        // Cache snapshots are already owned by the write, unlike live source
        // tiles. Transfer their geometry instead of cloning it a second time.
        const transfers =
          task.kind === TERRAIN_WORKER_TASK_KIND.WRITE_CACHE
            ? ([
                task.entry.reliefVertexMask.buffer,
                ...(task.entry.geometry
                  ? [
                      task.entry.geometry.positions.buffer,
                      task.entry.geometry.normals.buffer,
                      task.entry.geometry.indices.buffer,
                    ]
                  : []),
              ] as ArrayBuffer[])
            : [];
        if (transfers.length) active.worker.postMessage(task, transfers);
        else active.worker.postMessage(task);
        if (performance.now() - batchStartedAt >= MAX_DISPATCH_BATCH_MS) {
          // postMessage clones cache-owned inputs synchronously. Do not chain
          // a whole burst of large stitch/project copies inside one worker
          // completion or render callback. Yield a task so input/paint can run.
          // This bounds the batch, not the cost of an individual native copy.
          dispatchYieldTimer = setTimeout(() => {
            dispatchYieldTimer = undefined;
            pump();
          }, 0);
          return;
        }
      } catch (error) {
        fail(error);
      }
    }
  } finally {
    pumping = false;
    updateLoad();
  }
};

export const runTerrainWorkerTask = async (
  task: TerrainWorkerTask,
  signal?: AbortSignal
): Promise<TerrainWorkerResult> => {
  if (disposalError) throw disposalError;
  signal?.throwIfAborted();
  // Explicit non-browser path for headless unit tests and CPU benchmarks.
  // Browsers never silently fall back to blocking main-thread conversion.
  if (
    typeof Worker === "undefined" &&
    (typeof window === "undefined" || import.meta.env?.MODE === "test")
  ) {
    const { executeTerrainWorkerTask } = await import("./terrain-worker-task");
    if (disposalError) throw disposalError;
    // Match postMessage ownership in Node/test execution too. Stitching may
    // mutate its worker-owned arrays, never the source cache on the caller.
    return executeTerrainWorkerTask(structuredClone(task), signal);
  }
  return new Promise((resolve, reject) => {
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const job: Job = {
      task,
      signal,
      resolve: (result) => {
        cleanup();
        resolve(result);
      },
      reject: (error) => {
        cleanup();
        reject(error);
      },
    };
    const onAbort = () => {
      const index = queue.indexOf(job);
      if (index !== -1) queue.splice(index, 1);
      // Only multi-step idle profiling needs cooperative in-flight abort.
      // Keep the slot owned until its final reply, preventing crossed jobs.
      if (task.kind === TERRAIN_WORKER_TASK_KIND.CALIBRATE_CACHE) {
        slots
          .find((slot) => slot.job === job)
          ?.worker.postMessage({
            kind: TERRAIN_WORKER_CONTROL_KIND.CANCEL_CURRENT,
          });
      }
      job.reject(signal?.reason);
      if (task.kind !== TERRAIN_WORKER_TASK_KIND.CALIBRATE_CACHE) {
        // A cancelled job exclusively owns this slot. Stop obsolete conversion
        // as well as native cache I/O; shared source requests abort only after
        // their last consumer leaves. Unrelated worker jobs remain untouched.
        // Removed-slot guards discard even an already-queued late message.
        const active = slots.find((slot) => slot.job === job);
        if (active) removeSlot(active);
      }
      updateLoad();
      pump();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const before = queue.findIndex(
      (queued) => taskPriority(queued.task) > taskPriority(task)
    );
    queue.splice(before < 0 ? queue.length : before, 0, job);
    pump();
  });
};

if (import.meta.hot) {
  import.meta.hot.dispose(disposeTerrainWorkerPool);
  // MapLibre keeps imperative terrain runtimes beyond React refresh boundaries.
  // Replace both the retained closures and the worker pool after a kernel update;
  // otherwise a retained runtime can keep submitting to the disposed pool.
  import.meta.hot.accept(() => window.location.reload());
}
