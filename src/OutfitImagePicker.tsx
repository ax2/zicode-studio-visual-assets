import { useEffect, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import { OutfitImagePreview } from "./OutfitImagePreview";
import { PickerSearch, type PickerPage } from "./PickerSearch";
import type { Invoke } from "./VisualAssetsApp";

export { OutfitImagePreview } from "./OutfitImagePreview";

type Image = { id: number; name: string };
export type LibraryRequest = (request: Record<string, unknown>) => Promise<unknown>;

export function OutfitImagePicker({
  title,
  optional,
  selected,
  onSelect,
  request,
  libraryId,
  disabled,
  onBusyChange,
}: {
  title: string;
  optional?: boolean;
  selected?: Image;
  onSelect: (image?: Image) => void;
  request: LibraryRequest;
  libraryId: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [page, setPage] = useState<PickerPage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  function close(image?: Image) {
    setPage(undefined);
    setError("");
    opener.current?.focus();
    if (image) onSelect(image);
  }
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function readPage(after: number, query?: string) {
    const value = (await request({ kind: "list", after, query: query || undefined })) as {
      libraryId: string; page: NonNullable<PickerPage["results"]>;
    };
    const { assets, next } = value.page;
    if (value.libraryId !== libraryId || !Array.isArray(assets)) throw Error("invalid_library_page");
    // Both the catalog and the memory adapter page in ascending asset ID order.
    let last = after;
    for (const image of assets) {
      if (!Number.isSafeInteger(image.id) || image.id <= last || typeof image.name !== "string")
        throw Error("invalid_library_asset");
      last = image.id;
    }
    if (next !== null && (!Number.isSafeInteger(next) || next <= after || next < last))
      throw Error("invalid_library_cursor");
    return value.page;
  }
  async function list(query = "", cursors = [0]) {
    if (disabled || busy) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const results = await readPage(cursors[cursors.length - 1], query);
      if (active.current) setPage({ query, cursors, results });
    } catch {
      if (active.current) setPage({ query, cursors });
    } finally {
      if (active.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  async function choose() {
    if (disabled || busy) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    let imported = false;
    try {
      const value = (await request({ kind: "import" })) as { cancelled?: boolean; assetId: number; libraryId?: string };
      if (value.cancelled || !active.current) return;
      imported = true;
      if (!Number.isSafeInteger(value.assetId) || value.assetId < 1 ||
          (value.libraryId !== undefined && value.libraryId !== libraryId)) throw Error("invalid_import");
      const { assets } = await readPage(value.assetId - 1);
      if (!active.current) return;
      if (assets[0]?.id !== value.assetId) throw Error("missing_import");
      setPage(undefined);
      onSelect(assets[0]);
    } catch {
      if (active.current) setError(imported
        ? t("Could not verify the imported image. Check the library before importing again.")
        : t("Could not select this image. Retry the selection."));
    } finally {
      if (active.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  return (
    <fieldset className="ui-card visual-image-picker" disabled={disabled || busy}>
      <legend>{t(title)}</legend>
      <p>{t("Choosing a new image stores a local copy. Nothing is uploaded yet.")}</p>
      <button type="button" className="ui-button" onClick={() => void choose()}>
        {t("Choose new image")} · {t(title)}
      </button>
      <button type="button" className="ui-button" aria-expanded={!!page} ref={opener}
        onClick={() => page ? close() : void list()}>
        {t("Choose from library")} · {t(title)}
      </button>
      {optional && selected && (
        <button type="button" className="ui-button" onClick={() => onSelect()}>
          {t("Remove clothing reference")}
        </button>
      )}
      {selected && (
        <>
          <p><bdi translate="no">{selected.name}</bdi> · #{selected.id}</p>
          <OutfitImagePreview
            request={request}
            libraryId={libraryId}
            assetId={selected.id}
            label={t(title)}
          />
        </>
      )}
      {page && <PickerSearch page={page} list={list} close={close} />}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
// A busy reply can arrive after a write. Never replay a confirmation or a file dialog.
// Task status reads already have their own bounded retry loop in OutfitTask.
function canRetryRead(request: Record<string, unknown>) {
  if (request.kind !== "creation")
    return request.kind === "list" || request.kind === "preview" || request.kind === "readPreview";
  const action = request.action as { kind?: string } | undefined;
  return action?.kind === "settings" || action?.kind === "modelProfiles" ||
    action?.kind === "history" || action?.kind === "preview";
}

export function libraryRequest(invoke: Invoke, workspaceId: string): LibraryRequest {
  return async request => {
    const call = () => invoke("visual_assets_control", { workspaceId, request });
    try {
      return await call();
    } catch (error) {
      const code = error instanceof Error ? error.message : String(error);
      if (code !== "visual_assets_busy" || !canRetryRead(request)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return call();
    }
  };
}
