import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GenerationRecipes } from "./GenerationRecipes";
import type { CharacterRequest } from "./useCharacterRecords";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value }));
afterEach(cleanup);

const draft = {
  identityVersion: 1, appearanceVersion: null, styleVersion: null, referenceSetId: null,
  prompt: "Synthetic", negativePrompt: "", settingsJson: "{}",
};

function inputs(version: number) {
  return { recipe: { version, draft }, identity: "Identity " + version, appearance: null, style: null, referenceSet: null };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const version = (n: number) => button("Review recipe version " + n);

async function openPlan(versionNumber: number) {
  const saved = await screen.findByRole("region", { name: "Saved recipe inputs" });
  expect(within(saved).getByText("Identity " + versionNumber)).toBeTruthy();
  fireEvent.click(button("Local ComfyUI generation"));
  await waitFor(() => expect(button("Review local generation").disabled).toBe(false));
  fireEvent.click(button("Review local generation"));
  return await screen.findByRole("button", { name: "Confirm local generation" });
}

async function setup(secondReview: () => Promise<unknown>) {
  const readSecond = vi.fn<() => Promise<unknown>>().mockImplementationOnce(secondReview).mockResolvedValue(inputs(2));
  const request = vi.fn<CharacterRequest>(async action => {
    switch (action.kind) {
      case "recipes": return { entries: [{ id: "recipe", name: "Recipe" }], next: null };
      case "revisions": return { entries: [{ version: 1, text: "Identity" }], next: null };
      case "referenceSets": return { entries: [], next: null };
      case "recipeVersions": return { entries: [inputs(2).recipe, inputs(1).recipe], next: null };
      case "recipeInputs": return action.version === 2 ? readSecond() : inputs(1);
      default: throw Error("Unexpected recipe request");
    }
  });
  const generation = vi.fn<CharacterRequest>(async action => {
    if (action.kind === "list") return { attempts: [] };
    if (action.kind === "cancel") return {};
    if (action.kind !== "plan") throw Error("Unexpected generation request");
    const { version } = action.selection as { version: number };
    return {
      token: "plan-" + version,
      plan: { port: 8188, budget: { providerFeeLimit: 0 }, inputs: {
        settings: { checkpoint: "fixture", width: 512, height: 512, steps: 20, cfg: 7, seed: "1", denoise: 1 },
        references: [], positive: "Synthetic", negative: "",
      } },
    };
  });
  render(<GenerationRecipes id="character" disabled={false} request={request} generation={generation} />);
  fireEvent.click(button("Generation recipes"));
  await screen.findByRole("option", { name: "Recipe" });
  fireEvent.change(screen.getByRole("combobox", { name: "Choose generation recipe" }), { target: { value: "recipe" } });
  fireEvent.click(await screen.findByRole("button", { name: "Review recipe version 1" }));
  const firstConfirm = await openPlan(1);
  fireEvent.click(version(2));
  const actions = (kind: string) => generation.mock.calls.map(([action]) => action).filter(action => action.kind === kind);
  return { readSecond, firstConfirm, actions };
}

function expectNoReview() {
  expect(screen.queryByRole("region", { name: "Saved recipe inputs" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Local ComfyUI generation" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Confirm local generation" })).toBeNull();
}

it("retires the old review and cancels its token before a delayed version read completes", async () => {
  let finish!: (value: unknown) => void;
  const { actions, firstConfirm } = await setup(() => new Promise(resolve => { finish = resolve; }));
  expect(version(1).disabled).toBe(true);
  expect(version(2).disabled).toBe(true);
  expectNoReview();
  expect(firstConfirm.isConnected).toBe(false);
  expect(actions("cancel")).toEqual([{ kind: "cancel", token: "plan-1" }]);

  await act(async () => finish(inputs(2)));
  expect(actions("plan")).toHaveLength(1);
  await openPlan(2);
  expect(actions("plan")[1].selection).toEqual({ characterId: "character", recipeId: "recipe", version: 2 });
  expect(actions("cancel")).toEqual([{ kind: "cancel", token: "plan-1" }]);
  expect(actions("confirm")).toEqual([]);
});

it.each([
  { reason: "rejection", reply: null },
  { reason: "wrong version", reply: inputs(1) },
  ...Object.entries({
    identityVersion: 2, appearanceVersion: 4, styleVersion: 3, referenceSetId: 8,
    prompt: "Different", negativePrompt: "Different", settingsJson: '{"seed":18446744073709551615}',
  }).map(([field, value]) => ({
    reason: "same version with different " + field,
    reply: { ...inputs(2), recipe: { version: 2, draft: { ...draft, [field]: value } } },
  })),
])("clears stale generation after $reason and recovers on explicit retry", async ({ reply }) => {
  const { readSecond, actions } = await setup(async () => {
    if (!reply) throw Error("Read failed");
    return reply;
  });
  await waitFor(() => expect(version(2).disabled).toBe(false));
  expectNoReview();
  expect(screen.getByRole("alert").textContent).toBe("Could not load the saved recipe inputs.");
  expect(readSecond).toHaveBeenCalledOnce();
  expect(actions("cancel")).toEqual([{ kind: "cancel", token: "plan-1" }]);

  fireEvent.click(version(2));
  await openPlan(2);
  expect(readSecond).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(actions("plan")).toHaveLength(2);
  expect(actions("cancel")).toEqual([{ kind: "cancel", token: "plan-1" }]);
  expect(actions("confirm")).toEqual([]);
});
