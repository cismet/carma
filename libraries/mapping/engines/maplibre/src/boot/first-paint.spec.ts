// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SHELL_ID,
  SHELL_VERSION,
  getFirstPaint,
  pictureUrl,
  routeOfHash,
  showFirstPaint,
} from "./first-paint";

const OPTIONS = {
  pictureCache: "app.lastFrame",
  shellKey: "app.uiShell",
  skipRoutes: ["/outlet"],
  defaultShell: {
    routes: ["/"],
    html: "<button>default</button>",
    css: "",
    hostStyle: "",
  },
};

// newer Node versions put an empty `localStorage` of their own over jsdom's
const stored = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
});

const storeShell = (route: string, width = window.innerWidth) =>
  localStorage.setItem(
    `app.uiShell:${route}`,
    JSON.stringify({
      v: SHELL_VERSION,
      width,
      html: "<button>stored</button>",
      css: "",
      hostStyle: "",
    })
  );

const shownControls = () => getFirstPaint()?.shell?.content.textContent;

beforeEach(() => {
  document.getElementById(SHELL_ID)?.remove();
  delete (window as { __carmaFirstPaint?: unknown }).__carmaFirstPaint;
  stored.clear();
  window.location.hash = "";
});

describe("routeOfHash", () => {
  it("leaves out the view", () => {
    expect(routeOfHash("#/gesundheit?lat=51&lng=7")).toBe("/gesundheit");
    expect(routeOfHash("#/?lat=51")).toBe("/");
    expect(routeOfHash("")).toBe("/");
  });
});

describe("pictureUrl", () => {
  it("differs per view and is the same for the spellings of a start hash", () => {
    expect(pictureUrl("#/?zoom=17")).not.toBe(pictureUrl("#/?zoom=18"));
    expect(pictureUrl("#/")).toBe(pictureUrl(""));
  });
});

describe("showFirstPaint", () => {
  it("shows the default controls on a first visit", () => {
    showFirstPaint(OPTIONS);
    expect(shownControls()).toBe("default");
    expect(document.getElementById(SHELL_ID)?.hasAttribute("inert")).toBe(true);
  });

  it("shows the stored controls of the route", () => {
    storeShell("/gesundheit");
    window.location.hash = "#/gesundheit?zoom=17";
    showFirstPaint(OPTIONS);
    expect(shownControls()).toBe("stored");
  });

  it("does not show phone controls on a desktop", () => {
    storeShell("/", 390);
    showFirstPaint(OPTIONS);
    expect(shownControls()).toBe("default");
  });

  it("shows nothing for an unknown route without stored controls", () => {
    window.location.hash = "#/gesundheit";
    showFirstPaint(OPTIONS);
    expect(getFirstPaint()?.shell).toBeNull();
  });

  it("stays away from skipped routes", () => {
    storeShell("/outlet");
    window.location.hash = "#/outlet";
    showFirstPaint(OPTIONS);
    expect(getFirstPaint()).toBeUndefined();
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });

  it("has no picture where the browser offers no cache", async () => {
    showFirstPaint(OPTIONS);
    await expect(getFirstPaint()?.picture).resolves.toBeNull();
  });
});
