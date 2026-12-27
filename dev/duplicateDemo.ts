import type { Asset } from "../src/AssetLibrary";
import type { Library, LibraryRequest } from "./library";

type Check = { kind: "checkDuplicate"; libraryId: string; assetId: number; digest: string };
type Page = { libraryId: string; page: { assets: Asset[] } };

// Only the opt-in memory demo gets these synthetic thumbnails and source paths.
async function seed(library: Library) {
  const { libraryId } = await library({ kind: "list", after: 0 }) as Page;
  const canvas = document.createElement("canvas");
  canvas.width = 144;
  canvas.height = 96;
  const context = canvas.getContext("2d")!;
  for (let group = 1; group <= 21; group++) {
    context.fillStyle = "hsl(" + group * 16 + ", 40%, 65%)";
    context.fillRect(0, 0, 144, 96);
    context.fillStyle = "hsl(" + group * 16 + ", 42%, 35%)";
    context.fillRect(0, 60, 144, 36);
    const base64 = canvas.toDataURL("image/png").split(",")[1];
    for (let copy = 1; copy <= (group === 21 ? 52 : 2); copy++) {
      const name = copy === 52 ? "海岸终稿 · Coast.png" : "海岸色样 " + group + "-" + copy + ".png";
      const { assetId } = await library({ kind: "addPreview", base64, name }) as { assetId: number };
      if (copy === 52) {
        await library({ kind: "setTags", libraryId, assetId, previous: [], tags: ["蓝调"] });
        return assetId;
      }
    }
  }
}

export function duplicateDemo(library: Library): Library {
  const offlineId = seed(library);
  return async (request: LibraryRequest | Check) => {
    const missing = await offlineId;
    if (request.kind === "list") {
      return { ...await library(request) as Page, duplicateReviewAvailable: true };
    }
    if (request.kind !== "checkDuplicate") return library(request);

    // Yield between copies so cancellation can also be exercised offline.
    await new Promise(resolve => setTimeout(resolve, 12));
    const { libraryId, page } = await library({ kind: "list", after: request.assetId - 1 }) as Page;
    const asset = page.assets[0];
    if (libraryId !== request.libraryId || asset?.id !== request.assetId || asset.digest !== request.digest)
      throw Error("source_changed");
    return asset.id === missing
      ? { relative: "离线盘/" + asset.name, problem: "reference_volume_offline" }
      : { relative: "工作目录/" + asset.name, problem: null };
  };
}
