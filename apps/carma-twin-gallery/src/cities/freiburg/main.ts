import { startCarmaTwin } from "@carma-twin/start";
import { boot } from "./boot";

startCarmaTwin({ boot, loadApp: () => import("./app") });
