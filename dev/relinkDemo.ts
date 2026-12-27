import type { Asset } from "../src/AssetLibrary";
import type { Choice, Plan } from "../src/ReferenceRelinkReview";
import type { Library, LibraryRequest } from "./library";

type Sample = { name: string; base64: string };
type Action =
  | { operation: "preview"; assets: number[] }
  | { operation: "cancel"; token: string }
  | { operation: "apply"; token: string; choices: Choice[] };
type Request = LibraryRequest
  | { kind: "relinkReferences"; libraryId: string; action: Action }
  | { kind: "reauthorizeReference"; libraryId: string; assetId: number; revision: number };

// Synthetic folders only. Compare the sample PNGs, never imported files or paths.
export function relinkDemo(library: Library, [ridge, cove, dawn]: Sample[]) {
  const candidates = [
    { path: "Archive/" + ridge.name, image: ridge.base64 },
    { path: "Archive/" + cove.name, image: cove.base64 },
    { path: "Backup/" + dawn.name, image: cove.base64 },
  ];
  const sources = new Map<number, { previous: string; image: string; online: boolean }>();
  let libraryId: string;
  let preview: Plan | undefined;

  async function seed() {
    const listing = await library({ kind: "list", after: 0 }) as { libraryId: string };
    libraryId = listing.libraryId;
    const copy = { ...dawn, name: "晨光 · Dawn (copy).png" };
    for (const sample of [ridge, cove, dawn, copy]) {
      const { assetId } = await library({ kind: "addPreview", ...sample }) as { assetId: number };
      sources.set(assetId, { previous: "Originals/" + sample.name, image: sample.base64, online: false });
    }
  }

  function source(asset: number) {
    const item = sources.get(asset);
    if (!item) throw Error("reference_source_missing");
    return item;
  }

  function relink(action: Action) {
    if (action.operation === "preview") {
      const rows = action.assets.map(asset => {
        const { previous, image } = source(asset);
        const matches = candidates.flatMap((file, index) => file.image === image ? [index] : []);
        const conflict = candidates.some(file =>
          file.image !== image && file.path.split("/").pop() === previous.split("/").pop());
        return { asset, previous, matches, conflict };
      });
      preview = { token: crypto.randomUUID(), files: candidates.map(file => file.path), rows, unavailable: 0 };
      return structuredClone(preview);
    }

    const plan = preview;
    if (!plan || plan.token !== action.token) throw Error("reference_identity_changed");
    preview = undefined;
    if (action.operation === "cancel") return { cancelled: true };
    const { choices } = action;
    if (!choices.length || new Set(choices.map(choice => choice.asset)).size !== choices.length ||
      choices.some(({ asset, file }) => !plan.rows.some(row => row.asset === asset && row.matches.includes(file))))
      throw Error("reference_path_rejected");
    for (const { asset, file } of choices) {
      const item = source(asset);
      item.previous = plan.files[file];
      item.online = true;
    }
    return { updated: choices.length };
  }

  async function invoke(request: Request) {
    if ("libraryId" in request && request.libraryId !== libraryId) throw Error("visual_assets_library_changed");
    if (request.kind === "list") {
      const listing = await library(request) as { page: { assets: Asset[] } };
      for (const row of listing.page.assets) if (sources.has(row.id)) row.referenced = true;
      return listing;
    }
    if (request.kind === "preview" && sources.get(request.assetId)?.online === false)
      throw Error("reference_volume_offline");
    if (request.kind === "reauthorizeReference") {
      if (request.revision !== 1) throw Error("reference_identity_changed");
      source(request.assetId).online = true;
      preview = undefined;
      return { updated: true };
    }
    if (request.kind === "relinkReferences") return relink(request.action);
    return library(request);
  }

  return { seed, library: invoke };
}
