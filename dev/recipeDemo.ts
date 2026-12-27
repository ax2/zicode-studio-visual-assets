import type { RecipeDraft, RecipeVersion } from "../src/GenerationRecipeForm";
import type { CharacterRequest } from "../src/useCharacterRecords";

export const sampleCharacter = "traveller";

export function recipeDemo(zh: boolean): CharacterRequest {
  const inputs = {
    identity: zh ? ["山间旅人", "背相机的旅人"] : ["Hiker", "Hiker with a camera"],
    appearance: zh ? ["蓝色风衣"] : ["Blue coat"],
    style: zh ? ["水彩"] : ["Watercolour"],
  };
  const sets = [
    { id: 10, name: zh ? "傍晚" : "Dusk" },
    { id: 9, name: zh ? "清晨" : "Dawn" },
  ];
  const initial: RecipeDraft = {
    identityVersion: 1, appearanceVersion: null, styleVersion: null, referenceSetId: 9,
    prompt: zh ? "河岸边的薄雾" : "Mist on the river", negativePrompt: "", settingsJson: '{ "seed": 1 }',
  };
  const recipes = new Map<string, { name: string; history: RecipeVersion[] }>([
    ["river", { name: zh ? "河岸" : "Riverside", history: [{ version: 1, draft: initial }] }],
  ]);

  function resolve(draft: RecipeDraft) {
    const identity = inputs.identity[(draft.identityVersion ?? 0) - 1];
    const appearance = inputs.appearance[(draft.appearanceVersion ?? 0) - 1];
    const style = inputs.style[(draft.styleVersion ?? 0) - 1];
    const set = sets.find((item) => item.id === draft.referenceSetId);
    if (!identity || (draft.appearanceVersion !== null && !appearance) ||
      (draft.styleVersion !== null && !style) || (draft.referenceSetId !== null && !set)) {
      throw Error("visual_assets_recipe_inputs_invalid");
    }
    return {
      identity, appearance: appearance ?? null, style: style ?? null,
      referenceSet: set ? { name: set.name, references: [] } : null,
    };
  }

  // Validate the JSON shape without round-tripping integers through Number.
  function snapshot(draft: RecipeDraft) {
    resolve(draft);
    try {
      const value = JSON.parse(draft.settingsJson);
      if (!value || typeof value !== "object" || Array.isArray(value) ||
        new TextEncoder().encode(draft.settingsJson).length > 16384) throw Error();
    } catch {
      throw Error("visual_assets_recipe_settings_invalid");
    }
    return { ...draft };
  }

  const page = (entries: unknown[]) => ({ entries, next: null });
  return async (action) => {
    if (action.id !== sampleCharacter) throw Error("invalid_scope");
    switch (action.kind) {
      case "recipes":
        return page(Array.from(recipes, ([id, recipe]) => ({ id, name: recipe.name })));
      case "revisions": {
        const facet = action.facet;
        if (facet !== "identity" && facet !== "appearance" && facet !== "style") throw Error("invalid_facet");
        return page(inputs[facet].map((text, i) => ({ version: i + 1, text })).reverse());
      }
      case "referenceSets":
        return page(sets.map((set) => ({ ...set })));
      case "createRecipe": {
        const name = typeof action.name === "string" && action.name.trim();
        if (!name) throw Error("invalid_name");
        const id = "sample-" + recipes.size;
        recipes.set(id, { name, history: [{ version: 1, draft: snapshot(action.draft as RecipeDraft) }] });
        return { id, version: 1 };
      }
    }

    const recipe = typeof action.recipeId === "string" && recipes.get(action.recipeId);
    if (!recipe) throw Error("recipe_not_found");
    const { history } = recipe;
    switch (action.kind) {
      case "recipeVersions":
        return page(structuredClone(history));
      case "recipeInputs": {
        const row = history.find((entry) => entry.version === action.version);
        if (!row) throw Error("version_not_found");
        return { recipe: structuredClone(row), ...resolve(row.draft) };
      }
      case "appendRecipe": {
        if (action.previous !== history[0].version) throw Error("visual_assets_recipe_version_changed");
        const version = history[0].version + 1;
        history.unshift({ version, draft: snapshot(action.draft as RecipeDraft) });
        return { version };
      }
      default:
        throw Error("offline");
    }
  };
}
