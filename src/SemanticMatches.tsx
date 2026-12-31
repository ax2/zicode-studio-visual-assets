import { useId, useRef } from "react";
import { isImeComposing, t } from "@zicode/studio-sdk";
import { OutfitImagePreview } from "./OutfitImagePreview";
import type { LibraryRequest } from "./OutfitImagePicker";

export type Hit = { id: number; name: string; matched: string[] };

export function SemanticMatches({ matches, request, libraryId, selected, onSelect }: {
  matches: Hit[];
  request: LibraryRequest;
  libraryId: string;
  selected: number | null;
  onSelect: (id: number | null) => void;
}) {
  const prefix = useId();
  const previewId = prefix + "-preview";
  const trigger = useRef<HTMLButtonElement>(null);
  const names = matches.map(hit => hit.name.normalize().toLowerCase());
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);

  function focusTrigger() {
    trigger.current?.focus();
  }

  return (
    <ol className="visual-search-matches">
      {matches.map((hit, index) => {
        const expanded = selected === hit.id;
        const label = (counts.get(names[index]) ?? 0) > 1
          ? t("Library asset #{id}").replace("{id}", String(hit.id))
          : undefined;
        const hintId = prefix + "-asset-" + hit.id;
        return (
          <li key={hit.id} onKeyDown={event => {
            if (!expanded || event.key !== "Escape" || isImeComposing(event.nativeEvent)) return;
            event.preventDefault();
            event.stopPropagation();
            focusTrigger();
            onSelect(null);
          }}>
            <div className="ui-toolbar">
              <button type="button" ref={expanded ? trigger : null}
                className="ui-button" aria-expanded={expanded}
                aria-describedby={label ? hintId : undefined}
                aria-controls={expanded ? previewId : undefined}
                onClick={() => onSelect(expanded ? null : hit.id)}>
                <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
                <bdi translate="no">{hit.name}</bdi>
              </button>
              {label && <span id={hintId} className="ui-badge">{label}</span>}
              <bdi className="ui-muted" translate="no">{hit.matched.join("、")}</bdi>
            </div>
            {expanded && (
              <div id={previewId} className="visual-search-preview">
                <OutfitImagePreview request={request} libraryId={libraryId} assetId={hit.id}
                  label={label ? hit.name + " · " + label : hit.name} onRetry={focusTrigger} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
