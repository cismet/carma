import { vi } from "vitest";

// Canvas rendering is covered in browser checks, outside jsdom hook tests.
vi.mock("@excalidraw/excalidraw", () => ({
  Excalidraw: () => null,
  getSceneVersion: () => 0,
}));

if (typeof window !== "undefined") {
  window.URL.createObjectURL ??= () => "";
  window.URL.revokeObjectURL ??= () => undefined;
}

// The app reads its instance while it is evaluated, so the specs need one
// before their first import: the geoportal is Wuppertal's.
await import("./src/twins/wuppertal/install");
