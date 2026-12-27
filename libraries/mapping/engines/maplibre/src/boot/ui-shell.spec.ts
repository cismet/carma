// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { showFirstPaint, getFirstPaint, SHELL_ID } from "./first-paint";

const control = (id: string) => `<button data-test-id="${id}">${id}</button>`;
const HEADER = `<div id="bar">${control("first")}${control("late")}</div>`;

/** the module keeps the state of its one release */
const freshModule = async () => {
  vi.resetModules();
  return import("./ui-shell");
};

const frames = (count: number) => vi.advanceTimersByTime(count * 16);
const shell = () => getFirstPaint()?.shell?.content as HTMLElement;
const copyOf = (id: string) =>
  shell().querySelector<HTMLElement>(`[data-test-id=${id}]`) as HTMLElement;
/** as the page would show it: the own value or the nearest parent's */
const visibility = (element: HTMLElement | null): string => {
  for (let at = element; at; at = at.parentElement)
    if (at.style.visibility) return at.style.visibility;
  return "visible";
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "setTimeout",
      "clearTimeout",
    ],
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 20, 20)
  );
  window.location.hash = "";
  document.body.innerHTML = '<div id="root"></div>';
  showFirstPaint({
    pictureCache: "app.lastFrame",
    shellKey: "app.uiShell",
    defaultShell: {
      routes: ["/"],
      html: HEADER + control("zoom"),
      css: "",
      hostStyle: "",
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const root = () => document.querySelector("body > #root") as HTMLElement;

describe("releaseUiShell", () => {
  it("removes the copy once every control is on the page", async () => {
    const { releaseUiShell } = await freshModule();
    root().innerHTML = HEADER + control("zoom");
    releaseUiShell();
    frames(4);
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });

  it("keeps only the control that is still missing", async () => {
    const { releaseUiShell } = await freshModule();
    root().innerHTML = HEADER;
    releaseUiShell();
    frames(4);
    expect(visibility(copyOf("zoom"))).toBe("visible");
    expect(visibility(copyOf("first"))).toBe("hidden");
    root().innerHTML += control("zoom");
    frames(2);
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });

  it("keeps a group together until its last control is there", async () => {
    const { releaseUiShell } = await freshModule();
    root().innerHTML = control("first") + control("zoom");
    releaseUiShell({ groups: ["#bar"] });
    frames(4);
    expect(visibility(copyOf("first"))).toBe("visible");
    expect(visibility(copyOf("zoom"))).toBe("hidden");
    root().innerHTML += control("late");
    frames(2);
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });

  it("does not hold a group back for a control that never comes", async () => {
    const { releaseUiShell } = await freshModule();
    root().innerHTML = control("first") + control("zoom");
    releaseUiShell({ groups: ["#bar"] });
    vi.advanceTimersByTime(1100);
    expect(visibility(copyOf("first"))).toBe("hidden");
    expect(visibility(copyOf("late"))).toBe("visible");
    vi.advanceTimersByTime(3200);
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });

  it("takes everything away at once when asked to", async () => {
    const { releaseUiShell } = await freshModule();
    releaseUiShell({ atOnce: true });
    expect(document.getElementById(SHELL_ID)).toBeNull();
  });
});

describe("takeUiShell", () => {
  it("copies the controls without the map and without what is left out", async () => {
    const { takeUiShell } = await freshModule();
    root().innerHTML =
      '<canvas></canvas><div class="info">open</div><div class="row">layer</div>' +
      control("zoom");
    const { html } = await takeUiShell(root(), [".info"], [".row"]);
    expect(html).not.toContain("<canvas");
    expect(html).not.toContain("open");
    expect(html).toContain('class="row" data-shell-dim=""');
    expect(html).toContain('data-test-id="zoom"');
    // the page itself is left as it was
    expect(root().querySelector(".info")).not.toBeNull();
  });

  it("keeps the css rules that apply and none for a hovered control", async () => {
    const { takeUiShell } = await freshModule();
    const style = document.createElement("style");
    style.textContent =
      "button { color: red } button:hover { color: blue } .gone { color: green }";
    document.head.append(style);
    root().innerHTML = control("zoom");
    const { css } = await takeUiShell(root());
    style.remove();
    expect(css).toContain("red");
    expect(css).not.toContain("blue");
    expect(css).not.toContain("green");
  });
});

describe("splitSelectors", () => {
  it("splits at the commas between selectors only", async () => {
    const { splitSelectors } = await freshModule();
    expect(splitSelectors('a:where(.b, .c), [d="e,f"] g,h')).toEqual([
      "a:where(.b, .c)",
      '[d="e,f"] g',
      "h",
    ]);
  });
});
