import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { isImeComposing, t } from "@zicode/studio-sdk";

type Image = { id: number; name: string };
export type PickerPage = {
  query: string;
  cursors: number[];
  results?: { assets: Image[]; next: number | null };
};

export function PickerSearch({ page, list, close }: {
  page: PickerPage;
  list: (query: string, cursors?: number[]) => void;
  close: (image?: Image) => void;
}) {
  const [draft, setDraft] = useState(page.query);
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const focusedPage = useRef<PickerPage | null>(null);
  const { query, results, cursors } = page;
  const edited = draft !== query;

  useLayoutEffect(() => {
    if (focusedPage.current === page) return;
    focusedPage.current = page;
    input.current?.focus();
  }, [page]);

  function cancelOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || isImeComposing(event.nativeEvent, composing.current)) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  return (
    <div className="visual-picker-search">
      <div className="ui-toolbar">
        <input type="search" className="ui-input" ref={input} value={draft} maxLength={64}
          aria-label={t("Search image filenames")} placeholder={t("Search image filenames")}
          onChange={event => setDraft(event.target.value)}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={event => {
            cancelOnEscape(event);
            if (event.key !== "Enter" || event.repeat || isImeComposing(event.nativeEvent, composing.current)) return;
            event.preventDefault();
            list(draft);
          }} />
        <button type="button" onKeyDown={cancelOnEscape} className="ui-button" onClick={() => list(draft)}>{t("Search")}</button>
        <button type="button" onKeyDown={cancelOnEscape} className="ui-button" disabled={!draft && !query}
          onClick={() => { setDraft(""); list(""); }}>{t("Clear search")}</button>
        <button type="button" onKeyDown={cancelOnEscape} className="ui-button" onClick={() => close()}>{t("Cancel selection")}</button>
      </div>
      {edited ? (
        <p role="status">{t("Search again to show images for the new filename.")}</p>
      ) : !results ? (
        <div className="ui-toolbar">
          <p role="alert">{t("Could not load images from the library.")}</p>
          <button type="button" onKeyDown={cancelOnEscape} className="ui-button" onClick={() => list(query, cursors)}>{t("Try again")}</button>
        </div>
      ) : <>
        <div className="ui-toolbar">
          <span role="status">{t("Image selection page {page}").replace("{page}", String(cursors.length))}</span>
          <button type="button" onKeyDown={cancelOnEscape} className="ui-button ui-button--sm" disabled={cursors.length === 1}
            onClick={() => list(query, cursors.slice(0, -1))}>{t("Previous")}</button>
          <button type="button" onKeyDown={cancelOnEscape} className="ui-button ui-button--sm" disabled={results.next === null}
            onClick={() => { if (results.next !== null) list(query, [...cursors, results.next]); }}>{t("Next page")}</button>
        </div>
        {results.assets.length ? (
          <div className="visual-picker-results" key={JSON.stringify([query, cursors.length])}>
            {results.assets.map(image => (
              <button type="button" onKeyDown={cancelOnEscape} className="ui-button ui-button--secondary" key={image.id}
                aria-description={"#" + image.id} onClick={() => close(image)}>
                <span aria-hidden="true">#{image.id}</span>
                <bdi translate="no">{image.name}</bdi>
              </button>
            ))}
          </div>
        ) : <p role="status">{t("No filenames match this search.")}</p>}
      </>}
    </div>
  );
}
