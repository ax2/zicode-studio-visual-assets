// @vitest-environment node
import { expect, it } from "vitest";
import type { Asset } from "../src/AssetLibrary";
import type { Choice, Plan } from "../src/ReferenceRelinkReview";
import { memory } from "./library";
import { relinkDemo } from "./relinkDemo";

async function fixture() {
  const { seed, library } = relinkDemo(memory(), [
    { name: "Ridge.png", base64: "AQ==" },
    { name: "Cove.png", base64: "Ag==" },
    { name: "Dawn.png", base64: "Aw==" },
  ]);
  await seed();
  const { libraryId, page } = await library({ kind: "list", after: 0 }) as {
    libraryId: string; page: { assets: Asset[] };
  };
  const assets = page.assets.filter(asset => asset.referenced).map(asset => asset.id);
  const scope = { kind: "relinkReferences", libraryId } as const;
  const preview = (ids = assets) =>
    library({ ...scope, action: { operation: "preview", assets: ids } }) as Promise<Plan>;
  const apply = (token: string, choices: Choice[]) =>
    library({ ...scope, action: { operation: "apply", token, choices } });
  const read = (assetId: number) => library({ kind: "preview", libraryId, assetId, revision: 1 });
  return { library, scope, preview, apply, read };
}

it("matches sample content, leaves cancelled paths alone and reconnects only selected previews", async () => {
  const { library, scope, preview, apply, read } = await fixture();
  const initial = await preview();
  expect(initial.rows.map(row => [row.asset, row.matches, row.conflict])).toEqual([
    [1, [0], false], [2, [1, 2], false], [3, [], true], [4, [], false],
  ]);
  await library({ ...scope, action: { operation: "cancel", token: initial.token } });
  const choices = [{ asset: 1, file: 0 }, { asset: 2, file: 2 }];
  await expect(apply(initial.token, choices)).rejects.toThrow("reference_identity_changed");
  await expect(read(1)).rejects.toThrow("reference_volume_offline");
  const next = await preview();
  expect(next.rows).toEqual(initial.rows);
  expect(await apply(next.token, choices)).toEqual({ updated: 2 });
  await expect(apply(next.token, choices)).rejects.toThrow("reference_identity_changed");
  const after = await preview();
  expect(after.rows.map(row => row.previous)).toEqual([
    "Archive/Ridge.png", "Backup/Dawn.png", initial.rows[2].previous, initial.rows[3].previous,
  ]);
  await expect(read(1)).resolves.toHaveProperty("handle");
  await expect(read(2)).resolves.toHaveProperty("handle");
  await expect(read(3)).rejects.toThrow("reference_volume_offline");
});

it("rejects stale grants and invalid batches without partial updates or access to imports", async () => {
  const { library, scope, preview, apply, read } = await fixture();
  const plan = await preview();
  await expect(apply(plan.token, [{ asset: 1, file: 0 }, { asset: 3, file: 2 }]))
    .rejects.toThrow("reference_path_rejected");
  await expect(read(1)).rejects.toThrow("reference_volume_offline");
  const latest = await preview();
  expect(latest.rows).toEqual(plan.rows);
  await library({ kind: "reauthorizeReference", libraryId: scope.libraryId, assetId: 1, revision: 1 });
  await expect(read(1)).resolves.toHaveProperty("handle");
  await expect(apply(latest.token, [{ asset: 2, file: 1 }])).rejects.toThrow("reference_identity_changed");
  const added = await library({ kind: "addPreview", name: "test.png", base64: "AQ==" }) as { assetId: number };
  await expect(preview([added.assetId])).rejects.toThrow("reference_source_missing");
  await expect(library({ ...scope, libraryId: "other", action: { operation: "preview", assets: [1] } }))
    .rejects.toThrow("visual_assets_library_changed");
});
