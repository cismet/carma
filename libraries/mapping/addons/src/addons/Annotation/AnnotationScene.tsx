import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap } from "maplibre-gl";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from "@excalidraw/excalidraw/types/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/types/element/types";

import { redoScene, undoScene } from "./annotation-history";
import { dropProxies, staleProxies, unclipped } from "./annotation-clip";
import { applyPen, penFrom } from "./annotation-pen";
import { isAnnotationShape } from "./shape-tools";
import { sceneHasElementAt } from "./annotation-hit-test";
import { useDecorationScale } from "./annotation-normalize";
import { useStyleMarks } from "./annotation-style-marks";
import { loadTextFit } from "./annotation-text-fit";
import { usePlaneActive } from "./annotation-plane-active";
import { useGroundPlane, usePlaneFit } from "./annotation-plane";
import type { PlaneContent } from "./annotation-plane";
import { usePlanePointer } from "./annotation-plane-pointer";
import { sceneToLngLat } from "./annotation-scene-space";
import { useMapSceneSync } from "./map-scene-sync";
import type { AnnotationPen } from "./annotation-pen";
import type { AnnotationShape } from "./shape-tools";
import type { SceneProbe } from "./useDrawingPicker";
import type {
  AnnotationAnchor,
  AnnotationInset,
  AnnotationSyncLimits,
} from "./types";
import "./annotation-overlay.css";

/**
 * Set when excalidraw has loaded. Only its own change events read it, so it
 * is loaded with the component: excalidraw is over a megabyte and must not be
 * fetched on every start of an app that has the annotation addon.
 */
let getSceneVersion:
  | ((elements: readonly ExcalidrawElement[]) => number)
  | null = null;

const Excalidraw = lazy(() =>
  import("@excalidraw/excalidraw").then((module) => {
    getSceneVersion = module.getSceneVersion;
    return { default: module.Excalidraw };
  })
);

const PEN_DEFAULTS = {
  currentItemStrokeWidth: 1,
  currentItemStrokeStyle: "solid",
  currentItemRoughness: 0,
} satisfies Partial<AppState>;

/** what the focus must not be taken away from, because the user is using it */
const IN_USE =
  "input, textarea, select, button, a[href], [contenteditable=true]";

/** keeps a zoomed-to drawing clear of the map chrome, in px */
const ZOOM_PADDING = 80;

/** how far zooming to a drawing goes in, however small the drawing is */
const ZOOM_TO_MAX = 20;

/**
 * How far the drawing's box may move, in scene units, before the plane is
 * measured against it again. The plane is what this is for, and the plane
 * quantises its own margins to whole steps, so following every point of a
 * drag would resize nothing and cost a pass each time.
 */
const CONTENT_STEP = 64;

type SceneBox = { minX: number; minY: number; maxX: number; maxY: number };

const sceneBounds = (
  elements: readonly ExcalidrawElement[]
): SceneBox | null => {
  const box = elements.reduce<SceneBox | null>((current, element) => {
    if (element.isDeleted) {
      return current;
    }
    const minX = Math.min(element.x, element.x + element.width);
    const minY = Math.min(element.y, element.y + element.height);
    const maxX = Math.max(element.x, element.x + element.width);
    const maxY = Math.max(element.y, element.y + element.height);
    return current
      ? {
          minX: Math.min(current.minX, minX),
          minY: Math.min(current.minY, minY),
          maxX: Math.max(current.maxX, maxX),
          maxY: Math.max(current.maxY, maxY),
        }
      : { minX, minY, maxX, maxY };
  }, null);
  // a single point would make fitBounds pick an arbitrary zoom
  return box
    ? box.maxX - box.minX < 1 && box.maxY - box.minY < 1
      ? {
          minX: box.minX - 50,
          minY: box.minY - 50,
          maxX: box.maxX + 50,
          maxY: box.maxY + 50,
        }
      : box
    : null;
};

/** whether the plane would measure a different box for these two */
const contentMoved = (
  from: PlaneContent | null,
  to: PlaneContent | null
): boolean => {
  if (!from || !to) {
    return from !== to;
  }
  if (from.anchor !== to.anchor) {
    return true;
  }
  const moved = (a: number, b: number) => Math.abs(a - b) > CONTENT_STEP;
  return (
    moved(from.bounds.minX, to.bounds.minX) ||
    moved(from.bounds.minY, to.bounds.minY) ||
    moved(from.bounds.maxX, to.bounds.maxX) ||
    moved(from.bounds.maxY, to.bounds.maxY)
  );
};

const referencedFiles = (
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles
): BinaryFiles => {
  const ids = new Set(
    elements
      .filter((element) => !element.isDeleted)
      .map((element) => (element as { fileId?: string | null }).fileId)
      .filter((fileId): fileId is string => Boolean(fileId))
  );
  const kept: BinaryFiles = {};
  Object.keys(files).forEach((fileId) => {
    if (ids.has(fileId)) {
      kept[fileId] = files[fileId];
    }
  });
  return kept;
};

export type AnnotationSceneChrome = {
  hideMenu: boolean;
  hideZoom: boolean;
  hideTools: boolean;
  hideHelp: boolean;
  hideLibrary: boolean;
  hideHistory: boolean;
};

export type AnnotationSceneProps = {
  id: string;
  host: HTMLElement;
  libreMap: MaplibreMap | null;
  onProbe: (id: string, probe: SceneProbe | null) => void;
  onSceneEdit: (
    id: string,
    elements: readonly ExcalidrawElement[],
    files: BinaryFiles,
    anchor: AnnotationAnchor | null
  ) => void;
  savedElements?: readonly ExcalidrawElement[];
  savedFiles?: BinaryFiles;
  savedAnchor?: AnnotationAnchor;
  editable: boolean;
  live: boolean;
  shown: boolean;
  langCode: string;
  chrome: AnnotationSceneChrome;
  shape: AnnotationShape | null;
  /** what excalidraw switched to on its own, e.g. by a keyboard shortcut */
  onToolChange: (shape: AnnotationShape | null) => void;
  /** the pen this drawing was just used with, for all the others to take over */
  onPenChange: (pen: AnnotationPen) => void;
  /** read rather than passed, so a style tweak re-renders nothing */
  getPen: () => AnnotationPen | null;
  undoVersion: number;
  redoVersion: number;
  /** bumped when this drawing should be brought into view; 0 means never */
  zoomVersion: number;
  syncLimits: AnnotationSyncLimits;
  inset: Required<AnnotationInset>;
  zIndex: number;
};

export const AnnotationScene = ({
  id,
  host,
  libreMap,
  onProbe,
  onSceneEdit,
  savedElements,
  savedFiles,
  savedAnchor,
  editable,
  live,
  shown,
  langCode,
  chrome,
  shape,
  onToolChange,
  onPenChange,
  getPen,
  undoVersion,
  redoVersion,
  zoomVersion,
  syncLimits,
  inset,
  zIndex,
}: AnnotationSceneProps) => {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  // every pass over the drawing starts from the api, and the passes lay labels
  // out, see `annotation-text-fit`
  const handleApi = useCallback((next: ExcalidrawImperativeAPI) => {
    void loadTextFit().finally(() => setApi(next));
  }, []);
  const plane = usePlaneActive(libreMap);

  /**
   * The drawing lies on the ground and is put on screen by one matrix a frame,
   * so it follows bearing and pitch instead of being hidden by them. The plane
   * hangs past the map area by as much ground as the camera is looking at —
   * a rotation turns the corners out, a pitch pushes the far side a long way
   * out; the box is clipped back to the map area in CSS. It is measured before
   * the camera, because the camera is what puts the map area's middle in the
   * middle of that box.
   *
   * What the box is sized to is the drawing, not the camera: empty ground
   * costs canvas and holds nothing that could be cut. Only a drawing too big
   * for the budget is painted at less than full size — the whole box, the map
   * area with it, at `quality` box pixels per map pixel, magnified back by the
   * matrix, with `shrink` taken off the box's layout size. See `fitFor` and
   * `MIN_PLANE_QUALITY`.
   */
  const contentRef = useRef<PlaneContent | null>(null);
  const getContent = useCallback(() => contentRef.current, []);
  const [contentVersion, setContentVersion] = useState(0);
  const fit = usePlaneFit(
    libreMap,
    host,
    inset,
    plane,
    getContent,
    contentVersion
  );
  const { margin, shrink } = fit;
  const {
    inSync,
    onSceneChange,
    getAnchor,
    getPlaneCamera,
    reanchor,
    setAnchorZoom,
  } = useMapSceneSync(
    libreMap,
    api,
    box,
    editable,
    live,
    syncLimits,
    savedAnchor,
    plane,
    fit
  );
  const drawing = editable && inSync;
  const ground = useGroundPlane({
    map: libreMap,
    box,
    // the anchor rides with the camera, so the plane never mixes two of them
    getCamera: getPlaneCamera,
    enabled: plane,
  });
  usePlanePointer({
    map: libreMap,
    api,
    box,
    enabled: plane && drawing,
    toPlane: ground.screenToPlaneClient,
  });

  /**
   * Stroke width is screen referenced: it keeps the pixel size it was drawn at
   * while the geometry — text and images included — scales with the map.
   * See `annotation-normalize`.
   */
  const {
    normalize: normalizeDecoration,
    noteState,
    penPixels,
  } = useDecorationScale({
    api,
    libreMap,
    overlay: box,
    getAnchor,
    setAnchorZoom,
    // measured against what the plane is painted with, not where the map is
    getCamera: plane ? getPlaneCamera : undefined,
  });

  const markStyles = useStyleMarks({ api, overlay: box, penPixels });

  const versionRef = useRef(-1);
  const fileCountRef = useRef(-1);
  const settledRef = useRef(!savedElements?.length);

  const toolRef = useRef<string | null>(null);
  /**
   * Whether this scene holds the shared pen yet. Until it does it may not
   * report anything: a scene opens on `selection` with excalidraw's own
   * styles, and it goes on saying so both before the effect below runs — React
   * defers effects past the paint — and for a commit or two after, while
   * `setActiveTool` works its way through. Reporting any of that would replace
   * the pen the user is actually holding with this scene's defaults.
   */
  const penTakenRef = useRef(false);

  const handleChange = (
    elements: readonly ExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles
  ) => {
    onSceneChange(appState);
    noteState(appState, elements);
    // the panel excalidraw is about to render shows scene units, so the size
    // the user picked is marked on it by hand, see `annotation-style-marks`
    markStyles();

    const tool = appState.activeTool.type;
    if (editable && !penTakenRef.current) {
      // the scene reporting the tool we handed it is how it confirms the pen
      penTakenRef.current = tool === toolRef.current;
    } else if (editable) {
      // keyboard shortcuts and excalidraw's own tool resets come through here
      if (tool !== toolRef.current) {
        toolRef.current = tool;
        onToolChange(isAnnotationShape(tool) ? tool : null);
      }
      onPenChange(penFrom(appState));
    }

    if (!settledRef.current) {
      if (elements.length === 0) {
        return;
      }
      settledRef.current = true;
      // the restored drawing carries the scene values of the zoom it was saved
      // at, so it is put back on this one. After the paint, updateScene is not
      // excalidraw's to take while it is telling us about a change
      requestAnimationFrame(() => normalizeDecoration(true));
    }

    // an undo or a redo puts back an element array that was captured with
    // copies in it, which can leave one behind without its element or over an
    // element that draws itself again; a pass sorts both out
    if (staleProxies(elements)) {
      requestAnimationFrame(() => normalizeDecoration(true));
    }

    // the clipped copies are a rendering of elements that are already in
    // there, and the elements they stand for are hidden while they exist:
    // neither belongs in what is saved, see `annotation-clip`
    const drawing = unclipped(elements);

    // the plane is sized to the drawing, so it is told when the drawing grows
    const bounds = sceneBounds(drawing);
    const anchor = getAnchor();
    const content = bounds && anchor ? { anchor, bounds } : null;
    if (contentMoved(contentRef.current, content)) {
      contentRef.current = content;
      setContentVersion((version) => version + 1);
    }
    const version = getSceneVersion?.(drawing) ?? -1;
    const used = referencedFiles(drawing, files);
    const fileCount = Object.keys(used).length;
    if (version === versionRef.current && fileCount === fileCountRef.current) {
      return;
    }
    versionRef.current = version;
    fileCountRef.current = fileCount;
    onSceneEdit(id, drawing, used, getAnchor());
  };

  useEffect(() => {
    if (api && editable && shape) {
      toolRef.current = shape;
      api.setActiveTool({ type: shape, locked: true });
    }
  }, [api, editable, shape]);

  /**
   * One pen for every drawing: the tool and the styles the user last worked
   * with are taken over as the pencil arrives, so nothing resets underneath
   * them. Only on arrival — while a drawing is open the scene owns them, and
   * `onPenChange` carries every change back out.
   */
  useEffect(() => {
    if (!api || !editable) {
      penTakenRef.current = false;
      return;
    }
    const pen = getPen();
    if (!pen) {
      // nothing to take over: this scene is the one that defines the pen
      penTakenRef.current = true;
      return;
    }
    toolRef.current = pen.tool;
    // a tool that was handed over has to be confirmed before this scene speaks
    penTakenRef.current = !applyPen(api, pen);
  }, [api, editable, getPen]);

  // the paper is one sheet under all the scenes, see `AnnotationOverlay`
  useEffect(() => {
    api?.updateScene({ appState: { viewBackgroundColor: "transparent" } });
  }, [api]);

  const toScene = plane ? ground.screenToScene : undefined;
  useEffect(() => {
    onProbe(id, (clientX, clientY) =>
      sceneHasElementAt(api, box, clientX, clientY, toScene)
    );
    return () => onProbe(id, null);
  }, [api, box, id, onProbe, toScene]);

  const historyRef = useRef({ undoVersion, redoVersion });
  useEffect(() => {
    const previous = historyRef.current;
    historyRef.current = { undoVersion, redoVersion };
    if (!editable) {
      return;
    }
    const undone = undoVersion > previous.undoVersion;
    const redone = redoVersion > previous.redoVersion;
    if (!undone && !redone) {
      return;
    }
    const container = box?.querySelector<HTMLElement>(".excalidraw") ?? null;
    if (undone) {
      undoScene(container);
    }
    if (redone) {
      redoScene(container);
    }
    /**
     * What excalidraw hands back is the element array of an earlier moment,
     * copies and all, written in whatever anchor the drawing stood in then.
     * The copies go, so the pass makes the ones this camera needs, and the
     * pass reads every element into the anchor in use — see the stamp in
     * `annotation-normalize`.
     *
     * Straight away, in this handler: excalidraw puts the elements back into
     * the scene while it handles the shortcut, and paints them on the frame
     * that follows. A pass put off to that frame is one paint too late, and
     * what that paint shows is the drawing in the units of the anchor it was
     * captured in — the whole ratio between the two anchors, four times its
     * size or more, for as long as that frame lasts.
     *
     * The frame after as well, for what the scene does with the undo of its
     * own after this: the second pass finds the drawing already in this
     * anchor and stops at the first check.
     */
    const pass = () => {
      if (!api) {
        return;
      }
      const dropped = dropProxies(api.getSceneElementsIncludingDeleted());
      if (dropped) {
        api.updateScene({ elements: dropped, commitToHistory: false });
      }
      normalizeDecoration(true);
    };
    pass();
    requestAnimationFrame(pass);
  }, [api, box, editable, normalizeDecoration, redoVersion, undoVersion]);

  /**
   * The drawing held ready for the next stroke follows the camera, so whatever
   * is drawn in it starts at 100 %. It stops the moment it carries shapes:
   * element coordinates are read against the anchor, so moving it then would
   * drag the drawing across the ground. And before the saved elements have
   * landed a scene only looks untouched, hence `settledRef`.
   */
  useEffect(() => {
    if (!libreMap || !api || !editable) {
      return;
    }
    const follow = () => {
      if (
        !settledRef.current ||
        api.getSceneElements().some((element) => !element.isDeleted)
      ) {
        return;
      }
      reanchor();
    };
    follow();
    libreMap.on("moveend", follow);
    return () => {
      libreMap.off("moveend", follow);
    };
  }, [api, editable, libreMap, reanchor]);

  /**
   * The residual the matrix carried through the gesture is folded back into
   * the scene once the map is still: `useMapSceneSync` writes the camera for
   * where the map now stands, and the decoration is measured against it again.
   * From there the matrix is the identity until the next gesture.
   */
  useEffect(() => {
    if (!libreMap || !plane) {
      return;
    }
    const settle = () => normalizeDecoration(true);
    libreMap.on("moveend", settle);
    return () => {
      libreMap.off("moveend", settle);
    };
  }, [libreMap, normalizeDecoration, plane]);

  /**
   * Excalidraw only sees a shortcut that happens inside its own container:
   * without `handleKeyboardGlobally` its handler hangs off the container's
   * `onKeyDown`, and the container is what carries the focus. A zoom hands the
   * pencil to another scene, or moves the focus to a map control, while the
   * keystrokes stay where they were — reaching a scene that is now in view
   * mode, or nothing at all. So the focus follows the pencil, and follows the
   * map back after a zoom, but is never taken off something in use.
   */
  useEffect(() => {
    if (!box || !libreMap || !editable || !inSync) {
      return;
    }
    const container = box.querySelector<HTMLElement>(".excalidraw");
    if (!container) {
      return;
    }
    const take = () => {
      const active = document.activeElement;
      if (active === container) {
        return;
      }
      if (active instanceof HTMLElement && active.closest(IN_USE)) {
        return;
      }
      // the map and the other scenes are ours to take it from, the app is not
      if (active && active !== document.body && !host.contains(active)) {
        return;
      }
      container.focus({ preventScroll: true });
    };
    take();
    libreMap.on("moveend", take);
    return () => {
      libreMap.off("moveend", take);
    };
  }, [api, box, editable, host, inSync, libreMap]);

  /**
   * The wheel belongs to the map. Excalidraw would zoom its own camera, and
   * its clamp at 10% then stops the map from following any further, so the
   * event is taken away from it and handed to maplibre's scroll zoom instead.
   */
  useEffect(() => {
    if (!box || !libreMap) {
      return;
    }
    const forward = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      libreMap.getCanvasContainer().dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaZ: event.deltaZ,
          deltaMode: event.deltaMode,
          clientX: event.clientX,
          clientY: event.clientY,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          cancelable: true,
        })
      );
    };
    box.addEventListener("wheel", forward, { capture: true, passive: false });
    return () => box.removeEventListener("wheel", forward, true);
  }, [box, libreMap]);

  // capture, so excalidraw's canvas handler never sees the click and its
  // context menu stays away
  useEffect(() => {
    if (!box) {
      return;
    }
    const swallow = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    box.addEventListener("contextmenu", swallow, true);
    return () => box.removeEventListener("contextmenu", swallow, true);
  }, [box]);

  const zoomRef = useRef(zoomVersion);
  useEffect(() => {
    const previous = zoomRef.current;
    zoomRef.current = zoomVersion;
    if (zoomVersion <= previous || !api || !libreMap) {
      return;
    }
    const anchor = getAnchor();
    if (!anchor) {
      return;
    }
    const bounds = sceneBounds(unclipped(api.getSceneElements()));
    if (!bounds) {
      return;
    }

    // scene units are map pixels at the anchor zoom, measured from the anchor
    const topLeft = sceneToLngLat(anchor, bounds.minX, bounds.minY);
    const bottomRight = sceneToLngLat(anchor, bounds.maxX, bounds.maxY);

    const camera = libreMap.cameraForBounds(
      [
        [topLeft.lng, bottomRight.lat],
        [bottomRight.lng, topLeft.lat],
      ],
      { padding: ZOOM_PADDING, maxZoom: ZOOM_TO_MAX }
    );
    if (!camera?.center) {
      return;
    }
    libreMap.easeTo({
      center: camera.center,
      zoom: camera.zoom,
      duration: 500,
    });
  }, [api, getAnchor, libreMap, zoomVersion]);

  return createPortal(
    <div
      ref={setBox}
      className="carma-annotation-overlay"
      data-drawing={drawing ? "true" : "false"}
      data-plane={plane ? "true" : "false"}
      data-hide-menu={chrome.hideMenu ? "true" : "false"}
      data-hide-zoom={chrome.hideZoom ? "true" : "false"}
      data-hide-tools={chrome.hideTools ? "true" : "false"}
      data-hide-help={chrome.hideHelp ? "true" : "false"}
      data-hide-library={chrome.hideLibrary ? "true" : "false"}
      data-hide-history={chrome.hideHistory ? "true" : "false"}
      style={
        {
          position: "absolute",
          top: inset.top - margin.top,
          right: inset.right - margin.right + shrink.x,
          bottom: inset.bottom - margin.bottom + shrink.y,
          left: inset.left - margin.left,
          zIndex,
          pointerEvents: drawing ? "auto" : "none",
          visibility: inSync && shown ? "visible" : "hidden",
          // where the map area sits inside the box, which is the margin on
          // the near sides and the margin less the shrink on the far ones —
          // negative once the box is painted small enough, hence the polygon
          // clip in the stylesheet
          "--carma-plane-top": `${margin.top}px`,
          "--carma-plane-right": `${margin.right - shrink.x}px`,
          "--carma-plane-bottom": `${margin.bottom - shrink.y}px`,
          "--carma-plane-left": `${margin.left}px`,
        } as CSSProperties
      }
    >
      <Suspense fallback={null}>
        <Excalidraw
          excalidrawAPI={handleApi}
          onChange={handleChange}
          langCode={langCode}
          viewModeEnabled={!drawing}
          initialData={{
            elements: savedElements,
            files: savedFiles,
            appState: { viewBackgroundColor: "transparent", ...PEN_DEFAULTS },
          }}
        />
      </Suspense>
    </div>,
    host
  );
};
