import { useEffect, useRef } from "react";

import kernel from "./hairline/kernel.js?raw";
import cageSource from "./hairline/cage.js?raw";
import { t } from "./i18n";

/**
 * The vending machine from www.cismet.de: carma's hub with empty sockets and
 * the cage as a barred cabinet; pointing at a module drops it out and docks it.
 *
 * Both files are copies from web-main-website `hairline/`, unchanged: the
 * kernel is the core of @lucasmarkes/hairline (MIT), `cage.js` the figure
 * drawn for the website. Mounted the way the website's
 * `src/lib/hairline-local.ts` does it: the kernel declares `var HL`, the figure
 * reads it and hands its definition to `hairline()`.
 */

type Handle = { set(value: number): void; destroy(): void };
type Def = {
  range: [number, number, number];
  mount(host: { stage: HTMLElement; svg: SVGSVGElement; read: { textContent: string } }, value: number): Handle;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let HL: any;
let def: Def | undefined;

function load(): Def {
  if (!def) {
    HL ??= new Function(`${kernel}\nreturn HL;`)();
    new Function("HL", "hairline", cageSource)(HL, (d: Def) => (def = d));
  }
  return def!;
}

// as on www.cismet.de (web-main-website `src/lib/i18n.ts`, figCage)
const LABEL = t(
  "Ein Automat mit Gitterfront, aus dem ein Modul fällt und an seinen Platz am Kern rückt",
  "A vending machine with a grille front, from which a module drops and moves into its place at the core"
);

export function CageFigure({ intensity = 0.6 }: { intensity?: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const d = load();
    HL.inject(document);
    const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, el) as SVGSVGElement;
    // intensity to the figure's own number: two straight lines meeting at 0.5, as in the package
    const [lo, mid, hi] = d.range;
    const value = intensity <= 0.5 ? lo + (intensity / 0.5) * (mid - lo) : mid + ((intensity - 0.5) / 0.5) * (hi - mid);
    const handle = d.mount({ stage: el, svg, read: { textContent: "" } }, value);
    return () => {
      handle.destroy();
      svg.remove();
    };
  }, [intensity]);

  return (
    <figure className="fig">
      <div ref={ref} data-hairline="cage" role="img" aria-label={LABEL} />
    </figure>
  );
}
