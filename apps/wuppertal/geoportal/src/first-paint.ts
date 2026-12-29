/** Inline script of `index.html`, see `twin/first-paint.ts`. */
import { showTwinFirstPaint } from "@carma-twin/first-paint";
import { wuppertalBoot } from "./boot";
import { DEFAULT_SHELL } from "./default-shell";

showTwinFirstPaint(wuppertalBoot, DEFAULT_SHELL);
