import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CharacterPanel } from "./CharacterPanel";
import type { Invoke } from "./VisualAssetsApp";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value,
}));
afterEach(cleanup);

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const draft = {
  identityVersion: 1, appearanceVersion: null, styleVersion: null, referenceSetId: null,
  prompt: "River", negativePrompt: "", settingsJson: "{}",
};

async function openRecipes() {
  const actions: string[] = [];
  const invoke: Invoke = async (_command, args) => {
    const { kind, action } = args.request as { kind: string; action: {kind: string} };
    const key = kind + "." + action.kind;
    actions.push(key);
    switch (key) {
      case "characters.list": return { entries: [{ id: "c", name: "Traveler" }], next: null };
      case "characters.revisions": return { entries: [{ version: 1, text: "Traveler" }], next: null };
      case "characters.referenceSets": return { entries: [], next: null };
      case "characters.recipes": return { entries: [{ id: "r", name: "River" }], next: null };
      case "characters.createRecipe": throw Error("visual_assets_busy");
      case "characters.recipeVersions": return { entries: [{ version: 1, draft }], next: null };
      case "characters.recipeInputs": return { recipe: { version: 1, draft }, identity: "Traveler" };
      case "generation.list": return { attempts: [] };
      case "generation.plan": return { token: "fixture", plan: {
        port: 8188, inputs: { settings: { checkpoint: "offline" }, references: [], positive: "River" },
      } };
      case "generation.confirm": throw "visual_assets_busy";
      default: throw Error("Unexpected action " + key);
    }
  };
  render(<CharacterPanel invoke={invoke} workspaceId="test" libraryId="local"
    assets={[]} disabled={false} onChanged={vi.fn()} />);
  fireEvent.click(button("Characters"));
  await screen.findByRole("option", { name: "Traveler" });
  fireEvent.change(screen.getByRole("combobox", { name: "Choose character" }), { target: { value: "c" } });
  fireEvent.click(button("Generation recipes"));
  await screen.findByRole("option", { name: "River" });
  return actions;
}

it("does not recreate a recipe on a busy reply and leaves the draft available", async () => {
  const actions = await openRecipes();
  const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Recipe name" });
  fireEvent.change(name, { target: { value: "My draft" } });
  await waitFor(() => expect(button("Create generation recipe").disabled).toBe(false));
  fireEvent.click(button("Create generation recipe"));
  await screen.findByText("Could not save the generation recipe.");
  expect(name.value).toBe("My draft");
  expect(actions.filter(key => key === "characters.createRecipe")).toHaveLength(1);
});

it("reads back attempts instead of repeating a busy local generation confirmation", async () => {
  const actions = await openRecipes();
  fireEvent.change(screen.getByRole("combobox", { name: "Choose generation recipe" }), { target: { value: "r" } });
  fireEvent.click(await screen.findByRole("button", { name: "Review recipe version 1" }));
  fireEvent.click(await screen.findByRole("button", { name: "Local ComfyUI generation" }));
  await waitFor(() => expect(button("Review local generation").disabled).toBe(false));
  fireEvent.click(button("Review local generation"));
  fireEvent.click(await screen.findByRole("button", { name: "Confirm local generation" }));
  await screen.findByRole("button", { name: "Start another plan after checking" });
  expect(button("Review local generation").disabled).toBe(true);
  expect(screen.getByText(/previous confirmation outcome is unknown/)).toBeTruthy();
  expect(screen.queryByText(/Review the saved plan again/)).toBeNull();
  expect(actions.filter(key => key.startsWith("generation."))).toEqual([
    "generation.list", "generation.plan", "generation.confirm", "generation.list",
  ]);
});
