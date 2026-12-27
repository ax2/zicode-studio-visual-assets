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
  const [error, setError] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  function close(image?: Image) {
    setPage(undefined);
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
  async function list(query = "", cursors = [0]) {
    if (disabled || busy) return;
    setBusy(true);
    onBusyChange(true);
    setError(false);
    try {
      const after = cursors[cursors.length - 1];
      const value = (await request({ kind: "list", query: query || undefined, after })) as {
        libraryId: string; page: NonNullable<PickerPage["results"]>;
      };
      if (value.libraryId !== libraryId || (value.page.next !== null && value.page.next <= after))
        throw Error("invalid_library_page");
      if (active.current) setPage({ query, cursors, results: value.page });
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
    setError(false);
    try {
      const value = (await request({ kind: "import" })) as { cancelled?: boolean; assetId: number };
      if (value.cancelled || !active.current) return;
      const found = (await request({ kind: "list", after: value.assetId - 1 })) as {
        page: { assets: Image[] };
      };
      if (!active.current) return;
      setPage(undefined);
      onSelect(
        found.page.assets.find((image) => image.id === value.assetId) ?? {
          id: value.assetId,
          name: t("Selected image"),
        },
      );
    } catch {
      if (active.current) setError(true);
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
      {error && <p role="alert">{t("Could not select this image. Retry the selection.")}</p>}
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
