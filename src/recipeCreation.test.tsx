import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RecipeDraft } from "./GenerationRecipeForm";
import { GenerationRecipes } from "./GenerationRecipes";
import type { CharacterRequest } from "./useCharacterRecords";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(),
  t: (value: string) => value,
}));
afterEach(cleanup);

const prompt = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Generation prompt" });
const name = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Recipe name" });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

async function startCreation() {
  const existing = { id: "existing", name: "夜景" };
  const created = { id: "created", name: "晨光" };
  let complete!: () => void;
  let fail!: (error: Error) => void;
  const pending = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  let saved: RecipeDraft | undefined;
  const request = vi.fn<CharacterRequest>(async (action) => {
    switch (action.kind) {
      case "recipes":
        // The selected recipe need not be on the first page after a refresh.
        return { entries: [saved ? created : existing], next: saved ? created.id : null };
      case "revisions":
        return {
          entries: action.facet === "identity" ? [{ version: 1, text: "Identity" }] : [],
          next: null,
        };
      case "referenceSets":
        return { entries: [], next: null };
      case "createRecipe":
        await pending;
        saved = action.draft as RecipeDraft;
        return { id: created.id, version: 1 };
      case "recipeVersions":
        return {
          entries: [{
            version: action.recipeId === existing.id ? 5 : 1,
            draft: action.recipeId === existing.id
              ? { identityVersion: 1, appearanceVersion: null, styleVersion: null, referenceSetId: null,
                  prompt: "夜色", negativePrompt: "", settingsJson: "{}" }
              : saved,
          }],
          next: null,
        };
      default:
        throw Error("Unexpected request");
    }
  });

  render(<GenerationRecipes id="character" disabled={false} request={request} />);
  fireEvent.click(screen.getByRole("button", { name: "Generation recipes" }));
  await screen.findByRole("option", { name: existing.name });
  const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Choose generation recipe" });
  change(name(), created.name);
  change(prompt(), "山间晨雾");
  const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Create generation recipe" });
  await waitFor(() => expect(submit.disabled).toBe(false));
  fireEvent.click(submit);
  expect(submit.disabled).toBe(true);
  expect(select.disabled).toBe(false);

  const calls = (kind: string) => request.mock.calls.filter(([action]) => action.kind === kind);
  async function finish(success = true) {
    await act(async () => {
      if (success) complete();
      else fail(Error("creation failed"));
    });
    expect(calls("createRecipe")).toHaveLength(1);
    expect(calls("appendRecipe")).toHaveLength(0);
    expect(calls("recipes")).toHaveLength(success ? 2 : 1);
    if (success) expect(screen.getByRole("option", { name: created.name })).toBeTruthy();
  }
  return { select, finish, calls };
}

it("refreshes recipes without replacing the selected recipe or its pending edits", async () => {
  const { select, finish, calls } = await startCreation();
  change(select, "existing");
  await screen.findByRole("button", { name: "Review recipe version 5" });
  change(prompt(), "夜色里的新草稿");
  await finish();
  expect(select.value).toBe("existing");
  expect(prompt().value).toBe("夜色里的新草稿");
  expect(calls("recipeVersions")).toHaveLength(1);
});

it("leaves a different new recipe draft intact after switching away and back", async () => {
  const { select, finish } = await startCreation();
  change(select, "existing");
  await screen.findByRole("button", { name: "Review recipe version 5" });
  change(select, "");
  change(name(), "午后");
  change(prompt(), "逆光");
  await finish();
  expect(select.value).toBe("");
  expect(name().value).toBe("午后");
  expect(prompt().value).toBe("逆光");
});

it("opens the created recipe when its original form is still active", async () => {
  const { select, finish } = await startCreation();
  await finish();
  expect(select.value).toBe("created");
  expect(prompt().value).toBe("山间晨雾");
  expect(screen.getByRole("button", { name: "Review recipe version 1" })).toBeTruthy();
});

it("keeps a late creation failure out of another editor and does not replay the write", async () => {
  const { select, finish } = await startCreation();
  change(select, "existing");
  await screen.findByRole("button", { name: "Review recipe version 5" });
  change(prompt(), "保留此编辑");
  await finish(false);
  expect(select.value).toBe("existing");
  expect(prompt().value).toBe("保留此编辑");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("reports a failure in the original form and keeps the draft editable", async () => {
  const { select, finish } = await startCreation();
  await finish(false);
  expect(select.value).toBe("");
  expect(name().value).toBe("晨光");
  expect(prompt().value).toBe("山间晨雾");
  expect(prompt().disabled).toBe(false);
  expect(screen.getByRole("alert").textContent).toBe("Could not save the generation recipe.");
});
