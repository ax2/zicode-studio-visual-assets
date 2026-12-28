import { useLayoutEffect, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";

type ImageInfo = { id: number; name: string };
interface Props {
  asset: ImageInfo;
  page: ImageInfo[];
  previews: Record<number, { url: string }>;
  onError: () => void;
}

export function LibraryThumbnail({ asset, page, previews, onError }: Props) {
  const [open, setOpen] = useState(false);
  const label = t("Enlarge thumbnail") + " · #" + asset.id + " · " + asset.name;
  return (
    <>
      <button type="button" className="visual-thumbnail-open" aria-haspopup="dialog"
        aria-label={label} title={t("Enlarge thumbnail")} onClick={() => setOpen(true)}>
        <img src={previews[asset.id].url} alt={asset.name} onError={onError} />
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5" />
        </svg>
      </button>
      {open && <ThumbnailViewer page={page} previews={previews} initialId={asset.id}
        onDismiss={() => setOpen(false)} />}
    </>
  );
}

function ThumbnailViewer({ page, previews, initialId, onDismiss }: Pick<Props, "page" | "previews"> & {
  initialId: number;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(initialId);
  const [actual, setActual] = useState(false);
  const available = page.filter((image) => previews[image.id]?.url);
  const index = available.findIndex((image) => image.id === selected);
  const current = available[index];

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    if (!current) onDismiss();
  }, [current, onDismiss]);

  function move(step: number) {
    if (available.length < 2) return;
    setSelected(available[(index + step + available.length) % available.length].id);
  }

  return (
    <dialog className="visual-thumbnail-viewer" ref={dialog} aria-label={t("Thumbnail viewer")}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (actual && event.target instanceof HTMLDivElement) return;
        event.preventDefault();
        event.stopPropagation();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }}>
      <header>
        <strong>{t("Thumbnail viewer")}</strong>
        <button type="button" className="ui-button ui-button--sm" onClick={onDismiss}>
          {t("Close preview")}
        </button>
      </header>
      {current ? (
        <div key={current.id + String(actual)} className="visual-thumbnail-canvas"
          data-actual={actual} tabIndex={actual ? 0 : undefined}>
          <img src={previews[current.id].url} alt={current.name} />
        </div>
      ) : <p role="status">{t("Preview unavailable")}</p>}
      <div className="visual-thumbnail-caption" aria-live="polite" aria-atomic="true">
        {current && <><strong>#{current.id}</strong> · {current.name}</>}
      </div>
      <footer className="ui-toolbar">
        <button type="button" className="ui-button ui-button--sm" disabled={available.length < 2}
          onClick={() => move(-1)}>{t("Previous thumbnail")}</button>
        <span>{index + 1} / {available.length}</span>
        <button type="button" className="ui-button ui-button--sm" disabled={available.length < 2}
          onClick={() => move(1)}>{t("Next thumbnail")}</button>
        <button type="button" className="ui-button ui-button--sm" disabled={!current}
          onClick={() => setActual(!actual)}>
          {actual ? t("Fit to window") : t("Actual pixels")}
        </button>
      </footer>
    </dialog>
  );
}
