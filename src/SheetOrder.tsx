import { useId, useLayoutEffect, useRef } from "react";
import { t } from "@zicode/studio-sdk";

export type SheetItem = { id: number; name: string };

export function sheetAssetLabel(items: SheetItem[], item: SheetItem) {
  const name = item.name.normalize().toLowerCase();
  return items.some(other => other.id !== item.id && other.name.normalize().toLowerCase() === name)
    ? t("Library asset #{id}").replace("{id}", String(item.id))
    : undefined;
}

type Props = {
  items: SheetItem[];
  locked: boolean;
  change: (next: SheetItem[]) => void;
};

export function SheetOrder({ items, locked, change }: Props) {
  const orderId = useId();
  const list = useRef<HTMLOListElement>(null);
  const focus = useRef<{ id: number; action: number } | null>(null);

  // A moved button can become disabled at an edge. Keep keyboard focus on the same image.
  useLayoutEffect(() => {
    if (!focus.current) return;
    const { id, action } = focus.current;
    focus.current = null;
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return;
    const row = list.current?.children[index];
    const button = row?.querySelectorAll("button")[action];
    (button?.disabled ? row?.querySelector<HTMLButtonElement>("button:enabled") : button)?.focus();
  }, [items]);

  function move(index: number, step: -1 | 1) {
    const to = index + step;
    if (locked || !items[to]) return;
    const next = items.slice();
    [next[index], next[to]] = [items[to], items[index]];
    focus.current = { id: items[index].id, action: step === -1 ? 0 : 1 };
    change(next);
  }

  return <>
    <p className="ui-muted">{t("Use Alt + ↑ or ↓ on a sheet item to move it.")}</p>
    <ol className="visual-sheet-order" ref={list} aria-label={t("Contact sheet order")}>
      {items.map((item, index) => {
        const { id, name } = item;
        const assetLabel = sheetAssetLabel(items, item);
        const hintId = assetLabel ? orderId + "-" + id : undefined;
        const position = (index + 1) + " / " + items.length;
        const label = " · " + position + " · " + name;
        return <li key={id} onKeyDown={event => {
          if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          move(index, event.key === "ArrowUp" ? -1 : 1);
        }}>
          <span className="visual-sheet-position">{position}</span>
          <span>
            <bdi translate="no" title={name}>{name}</bdi>
            {assetLabel && <> · <span className="ui-badge" id={hintId}>{assetLabel}</span></>}
          </span>
          <div className="ui-toolbar">
            <button type="button" className="ui-button ui-button--sm"
              aria-describedby={hintId}
              aria-label={t("Move earlier in sheet") + label} aria-keyshortcuts="Alt+ArrowUp"
              disabled={locked || index === 0} onClick={() => move(index, -1)}>{t("Move earlier in sheet")}</button>
            <button type="button" className="ui-button ui-button--sm"
              aria-describedby={hintId}
              aria-label={t("Move later in sheet") + label} aria-keyshortcuts="Alt+ArrowDown"
              disabled={locked || index === items.length - 1} onClick={() => move(index, 1)}>{t("Move later in sheet")}</button>
            <button type="button" className="ui-button ui-button--sm ui-button--ghost"
              aria-describedby={hintId}
              aria-label={t("Remove from sheet") + label} title={t("Remove from sheet") + " · " + name}
              disabled={locked} onClick={() => {
                const neighbor = items[index + 1] ?? items[index - 1];
                focus.current = neighbor ? { id: neighbor.id, action: 2 } : null;
                change(items.filter(item => item.id !== id));
              }}>{t("Remove")}</button>
          </div>
        </li>;
      })}
    </ol>
  </>;
}
