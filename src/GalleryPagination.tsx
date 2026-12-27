import { t } from "@zicode/studio-sdk";

export function GalleryPagination({ page, next, disabled, pending, onPrevious, onNext, onSearch }: {
  page: number;
  next?: number | null;
  disabled: boolean;
  pending: boolean;
  onPrevious: () => void;
  onNext: (cursor: number) => void;
  onSearch: () => void;
}) {
  return (
    <nav className="ui-toolbar" aria-label={t("Pagination")}>
      <button
        type="button"
        className="ui-button"
        disabled={disabled || pending || page < 2}
        onClick={onPrevious}
      >
        {t("Previous")}
      </button>
      <span>{page}</span>
      <button
        type="button"
        className="ui-button"
        disabled={disabled || pending || next == null}
        onClick={() => { if (next != null) onNext(next); }}
      >
        {t("Next")}
      </button>
      {pending && (page > 1 || next != null) && (
        <button type="button" className="ui-button" disabled={disabled} onClick={onSearch}>
          {t("Search from first page")}
        </button>
      )}
    </nav>
  );
}
