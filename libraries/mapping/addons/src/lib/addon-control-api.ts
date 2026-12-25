import { z } from "zod";

import type { ApiFunctionDescription } from "@carma-api";

/**
 * The API functions every page with addons has: listing and switching its
 * addons, and keeping one with its settings under a name. The code is in
 * `addon-control-functions.ts`.
 *
 * Data only: the build reads this file for `api.json` without the app, so it
 * imports zod and types, nothing else.
 */

const noInput = z.object({});
const done = z.null().describe("nothing; the call has been carried out");
const settings = z.record(z.string(), z.unknown());

const addonRow = z.object({
  kind: z.string().describe("what addons.set takes"),
  name: z.string().describe("German name"),
  description: z.string().describe("one line of German on what it does"),
  declared: z.boolean().describe("the route brings it, with its own settings"),
  mounted: z
    .boolean()
    .describe("switched on; some addons work in the 3D view only"),
  lockedReason: z
    .string()
    .optional()
    .describe("why it cannot be switched here, or what that takes"),
  blockAgents: z.boolean().optional().describe("true: an AI may not switch it"),
});

const addonOutcome = z.object({
  row: addonRow.describe("the addon after the switch"),
  needs: z
    .array(z.string())
    .describe(
      "channels the addon reads that no running addon writes yet; switch on the addon that writes them"
    ),
  functions: z
    .array(z.string())
    .describe("API functions the addon brings, ready to be called"),
});

const workflow = z.object({
  name: z.string().min(1).describe("unique on the page"),
  kind: z.string().min(1).describe("the addon kind as addons.list gives it"),
  config: settings
    .optional()
    .describe("the addon's settings, when it needs some to be switched on"),
});

const workflowName = z.string().min(1).describe("name of the saved workflow");

export const addonControlApi = {
  listAddons: {
    name: "addons.list",
    title: "Addons of the page",
    description:
      "The page's addons, one row each: kind, German name, what it does, whether it runs, and why it cannot be switched where that is so.",
    input: noInput,
    output: z.array(addonRow),
    ai: true,
    readOnly: true,
  },
  setAddon: {
    name: "addons.set",
    title: "Switch an addon",
    description:
      "Switches an addon on or off, like its switch in the Addons panel, and answers with the functions it brings once they can be called. To compare layers switch on comparingControl and go on with compare.set.",
    input: z.object({
      kind: z
        .string()
        .min(1)
        .describe("the addon kind, e.g. floodSimulation; see addons.list"),
      enabled: z.boolean(),
      config: settings
        .optional()
        .describe(
          "settings for an addon the route does not bring, {} for its defaults; one the route brings keeps the route's. An addon switched on with settings is gone after a reload"
        ),
    }),
    output: addonOutcome,
    ai: true,
  },
  listWorkflows: {
    name: "workflows.list",
    title: "Saved workflows",
    description:
      "The workflows saved on this page. A workflow is one addon with its settings under a name.",
    input: noInput,
    output: z.array(workflow),
    ai: true,
    readOnly: true,
  },
  saveWorkflow: {
    name: "workflows.save",
    title: "Save a workflow",
    description:
      "Saves one addon with its settings under a name, in the browser of this page, in place of a workflow with the same name. workflows.run switches it on and off.",
    input: workflow,
    output: z.object({
      replaced: z.boolean().describe("the name was taken before"),
    }),
    ai: true,
  },
  deleteWorkflow: {
    name: "workflows.delete",
    title: "Delete a saved workflow",
    description:
      "Deletes a saved workflow. Only one the user named or you saved.",
    input: z.object({ name: workflowName }),
    output: done,
    ai: true,
  },
  runWorkflow: {
    name: "workflows.run",
    title: "Switch a saved workflow",
    description:
      "Switches the addon of a saved workflow on, with the workflow's settings, or off.",
    input: z.object({ name: workflowName, enabled: z.boolean() }),
    output: addonOutcome,
    ai: true,
  },
} as const satisfies Record<string, ApiFunctionDescription>;

export type SavedWorkflow = z.output<typeof workflow>;
