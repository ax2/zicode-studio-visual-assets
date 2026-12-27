import { useLayoutEffect, useRef, useState } from "react";
import { isImeComposing, t } from "@zicode/studio-sdk";
import type { Collection } from "./Collections";

export function useCollectionFilter(collections: Collection[], selected: string, memberships?: string[]) {
  const [query, setQuery] = useState("");
  const [joinedOnly, setJoinedOnly] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const needle = query.trim().toLowerCase();
  const active = !!needle || joinedOnly;
  const results = active
    ? collections.filter(entry =>
        (!joinedOnly || memberships?.includes(entry.id)) && entry.name.toLowerCase().includes(needle))
    : collections;
  const target = results.find(entry => entry.id === selected);
  const hidden = !!selected && !target;

  function clear() {
    setQuery("");
    setJoinedOnly(false);
  }

  return { query, setQuery, joinedOnly, setJoinedOnly, results, target, hidden, select, clear,
    active, total: collections.length };
}

export function CollectionSearch({ filter, disabled, assetName }: {
  filter: ReturnType<typeof useCollectionFilter>;
  disabled: boolean;
  assetName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const forAsset = assetName !== undefined;
  useLayoutEffect(() => {
    if (forAsset) input.current?.focus();
  }, [forAsset]);

  const search = t("Search collection names");
  return (
    <>
      <div className="ui-toolbar visual-assets-collection-search">
        <input
          ref={input}
          type="search"
          className="ui-input"
          placeholder={search}
          aria-label={forAsset ? t("Search collections for {name}").replace("{name}", () => assetName) : search}
          value={filter.query}
          disabled={disabled}
          onChange={event => filter.setQuery(event.target.value)}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={event => {
            if (isImeComposing(event.nativeEvent, composing.current)) return;
            if (event.key === "Escape" && (filter.query || filter.joinedOnly)) {
              event.preventDefault();
              event.stopPropagation();
              filter.clear();
            } else if (event.key === "ArrowDown" && filter.results.length) {
              event.preventDefault();
              filter.select.current?.focus();
            }
          }}
        />
        <button type="button" className="ui-button ui-button--sm"
          disabled={disabled || (!filter.query && !filter.joinedOnly)}
          onClick={() => { filter.clear(); input.current?.focus(); }}>
          {t("Clear collection filters")}
        </button>
        {forAsset && <label>
          <input type="checkbox" checked={filter.joinedOnly} disabled={disabled}
            onChange={event => filter.setJoinedOnly(event.target.checked)} />
          {t("Only collections containing this image")}
        </label>}
      </div>
      {filter.active && <p className="ui-muted" role="status">
        {filter.results.length
          ? t("Matching collections · {count} / {total}")
            .replace("{count}", String(filter.results.length)).replace("{total}", String(filter.total))
          : t("No matching collections.")}
      </p>}
      {filter.target && <p>{t("Selected collection")} · <bdi translate="no">{filter.target.name}</bdi></p>}
    </>
  );
}
