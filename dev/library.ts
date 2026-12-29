import type { Asset } from "../src/AssetLibrary";
import type { Collection, CollectionEdit } from "../src/Collections";

export type LibraryRequest =
  | { kind: "addPreview"; name: string; base64: string; seed?: number }
  | { kind: "list"; after: number; query?: string; tag?: string; collectionId?: string; duplicatesOnly?: boolean }
  | { kind: "searchConcepts"; libraryId: string; query: string; concepts: string[] }
  | { kind: "preview"; libraryId: string; assetId: number; revision: number }
  | { kind: "readPreview"; handle: string }
  | { kind: "setTags"; libraryId: string; assetId: number; tags: string[]; previous: string[] }
  | { kind: "setPreviewLabels"; libraryId: string; assetId: number; digest: string; labels: string[]; previous: string[] }
  | { kind: "changeCollections"; libraryId: string; edit: CollectionEdit };

export type Library = (request: LibraryRequest) => Promise<unknown>;
export const native: Library = async request => {
  const response = await fetch("/__studio/visual-assets", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
  });
  if (!response.ok) throw Error("visual_assets_unavailable");
  const result = await response.json();
  if (result.error) throw Error(result.error);
  return result.data;
};

export async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function memory(): Library {
  const assets: Asset[] = [];
  const previews = new Map<string, string>();
  const collections: Collection[] = [];
  const libraryId = crypto.randomUUID();
  const byId = (id: number) => {
    const asset = assets.find(row => row.id === id);
    if (!asset) throw Error("visual_assets_not_found");
    return asset;
  };
  return async request => {
    if ("libraryId" in request && request.libraryId !== libraryId) throw Error("visual_assets_library_changed");
    switch (request.kind) {
      case "list": {
        const { after, query, tag, collectionId, duplicatesOnly } = request;
        const rows = assets.filter(row => row.id > after && (!query || row.name.includes(query)) &&
          (!tag || row.tags?.includes(tag)) && (!collectionId || row.collectionIds?.includes(collectionId)) &&
          (!duplicatesOnly || assets.some(other => other !== row && other.digest === row.digest)));
        return structuredClone({ libraryId, collections, page: {assets:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null} });
      }
      case "addPreview": {
        const hash = await digest(Uint8Array.from(atob(request.base64), c => c.charCodeAt(0)));
        previews.set(hash, request.base64);
        const id = assets.length + 1;
        assets.push({ id, digest:hash, name:request.name, tags:[], collectionIds:[] });
        return {assetId:id};
      }
      case "preview":
        if (request.revision !== 1) throw Error("visual_assets_preview_missing");
        return { handle:byId(request.assetId).digest };
      case "readPreview":
        if (!previews.has(request.handle)) throw Error("visual_assets_preview_missing");
        return { mimeType:"image/png", base64:previews.get(request.handle) };
      case "setTags":
      case "setPreviewLabels": {
        const asset = byId(request.assetId);
        const field = request.kind === "setTags" ? "tags" : "previewLabels";
        if (JSON.stringify(asset[field] ?? []) !== JSON.stringify(request.previous) ||
          (request.kind === "setPreviewLabels" && asset.digest !== request.digest)) throw Error("visual_assets_tags_changed");
        const values = request.kind === "setTags" ? request.tags : request.labels;
        if (values.length > 16 || values.some(s => !s.trim() || [...s.trim()].length > 32 || /[,，\p{Cc}]/u.test(s)))
          throw Error("visual_assets_invalid_tags");
        asset[field] = [...new Set(values.map(s => s.trim()))].sort();
        return { [field]: [...asset[field]] };
      }
      case "changeCollections": {
        const e = request.edit;
        if ("name" in e && (!e.name.trim() || [...e.name.trim()].length > 64)) throw Error("visual_assets_invalid_collection_name");
        if ("name" in e && collections.some(c => c.name === e.name.trim() && (e.kind === "create" || e.id !== c.id)))
          throw Error("visual_assets_collection_name_used");
        if (e.kind === "create") {
          const id = crypto.randomUUID();
          collections.push({id, name:e.name.trim()});
          return {id};
        }
        const group = collections.find(row => row.id === e.id);
        if (!group || ("previous" in e && e.previous !== group.name)) throw Error("visual_assets_collection_changed");
        if (e.kind === "membership") {
          const row = byId(e.assetId);
          const ids = new Set(row.collectionIds);
          if (e.member) ids.add(e.id); else ids.delete(e.id);
          row.collectionIds = [...ids];
        } else if (e.kind === "rename") group.name = e.name.trim();
        else {
          collections.splice(collections.indexOf(group),1);
          for (const row of assets) row.collectionIds = row.collectionIds?.filter(id => id !== e.id);
        }
        return {};
      }
      default: throw Error("unsupported_request");
    }
  };
}
