import { expect, it } from "vitest";
import { recipeDemo, sampleCharacter } from "./recipeDemo";
import type { RecipeVersion } from "../src/GenerationRecipeForm";

function session() {
  const request = recipeDemo(true);
  const send = (kind: string, fields = {}) => request({ id: sampleCharacter, recipeId: "river", kind, ...fields });
  const entries = async () => (await send("recipeVersions") as { entries: RecipeVersion[] }).entries;
  return { send, entries };
}

it("rejects a stale save without changing either historical input snapshot", async () => {
  const { send, entries } = session();
  const [a] = await entries();
  const [b] = await entries();
  a.draft.prompt = "尚未保存的河面";
  const settingsJson = '{\n  "seed": 9223372036854775807\n}';
  const draft = { ...b.draft, identityVersion: 2, referenceSetId: 10, settingsJson };
  expect(await send("appendRecipe", { previous: b.version, draft })).toEqual({ version: 2 });
  draft.identityVersion = 1;
  await expect(send("appendRecipe", { previous: a.version, draft: a.draft }))
    .rejects.toThrow("visual_assets_recipe_version_changed");
  expect(await send("recipeInputs", { version: 1 })).toMatchObject({
    identity: "山间旅人", referenceSet: { name: "清晨" }, recipe: { draft: { prompt: "河岸边的薄雾" } },
  });
  expect(await send("recipeInputs", { version: 2 })).toMatchObject({
    identity: "背相机的旅人", referenceSet: { name: "傍晚" }, recipe: { draft: { settingsJson } },
  });
  const [latest] = await entries();
  expect(await send("appendRecipe", { previous: 2, draft: latest.draft })).toEqual({ version: 3 });
  expect((await entries()).map((row) => row.version)).toEqual([3, 2, 1]);
  expect((await session().entries()).map((row) => row.version)).toEqual([1]);
});

it("keeps newly created histories separate and resolves optional bindings", async () => {
  const { send, entries } = session();
  const draft = { ...(await entries())[0].draft, appearanceVersion: 1, styleVersion: 1, referenceSetId: null };
  const { id } = await send("createRecipe", { name: "山城", draft }) as { id: string };
  expect(await send("recipes")).toMatchObject({ entries: [{ id: "river" }, { id, name: "山城" }] });
  expect(await send("recipeInputs", { recipeId: id, version: 1 })).toMatchObject({
    appearance: "蓝色风衣", style: "水彩", referenceSet: null,
  });
  expect(await send("recipeInputs", { version: 1 })).toMatchObject({ appearance: null, style: null });
});

it("rejects unavailable inputs, invalid or oversized settings, and non-recipe actions", async () => {
  const { send, entries } = session();
  const [original] = await entries();
  const append = (patch: object) => send("appendRecipe", { previous: 1, draft: { ...original.draft, ...patch } });
  for (const patch of [{ identityVersion: null }, { referenceSetId: 23 }, { styleVersion: 3 }])
    await expect(append(patch)).rejects.toThrow("visual_assets_recipe_inputs_invalid");
  for (const settingsJson of ["[]", "null", "{", JSON.stringify({ text: "景".repeat(5500) })])
    await expect(append({ settingsJson })).rejects.toThrow("visual_assets_recipe_settings_invalid");
  await expect(send("recipeInputs", { version: 2 })).rejects.toThrow("version_not_found");
  await expect(send("recipes", { id: "foreign" })).rejects.toThrow("invalid_scope");
  await expect(send("confirm")).rejects.toThrow("offline");
  expect(await entries()).toEqual([original]);
});
