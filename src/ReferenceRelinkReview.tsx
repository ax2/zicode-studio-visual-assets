import { useId, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";

type Row = { asset: number; previous: string; matches: number[]; conflict: boolean };
export type Plan = { token: string; files: string[]; rows: Row[]; unavailable: number };
export type Choice = { asset: number; file: number };

type Props = {
  plan: Plan;
  disabled: boolean;
  onApply: (choices: Choice[]) => void;
  onCancel: () => void;
};

export function ReferenceRelinkReview({ plan, disabled, onApply, onCancel }: Props) {
  const [filter, setFilter] = useState("all");
  const [selection, setSelection] = useState<Record<number, string>>({});
  const selectedFilter = useRef<HTMLButtonElement>(null);
  const scope = useId();

  // Always derive the full write set from the preview, never from the filtered rows.
  const selected = plan.rows.filter(row => selection[row.asset]);
  const views = [
    { id: "all", name: t("All references"), rows: plan.rows },
    { id: "missing", name: t("No matching original"), rows: plan.rows.filter(row => !row.matches.length && !row.conflict) },
    { id: "conflict", name: t("Same name, different content"), rows: plan.rows.filter(row => row.conflict) },
    { id: "multiple", name: t("Multiple matches"), rows: plan.rows.filter(row => row.matches.length > 1) },
    { id: "selected", name: t("Selected references"), rows: selected },
  ];
  const visible = views.find(view => view.id === filter)?.rows ?? plan.rows;
  const shown = visible.filter(row => selection[row.asset]).length;
  const hidden = selected.length - shown;

  return <>
    {plan.unavailable > 0 && <p role="status">{t("Unreadable files skipped") + " · " + plan.unavailable}</p>}
    <div className="ui-toolbar" role="group" aria-label={t("Filter references")}>
      {views.map(view => <button key={view.id} type="button" className="ui-button ui-button--sm"
        ref={view.id === "selected" ? selectedFilter : undefined}
        aria-pressed={filter === view.id} onClick={() => setFilter(view.id)}>
        {view.name + " · " + view.rows.length}
      </button>)}
    </div>
    <div key={filter} className="visual-assets-relink-rows">
      {!visible.length && <p role="status">{t("No references match this filter.")}</p>}
      {visible.map(row => <div key={row.asset} className="visual-assets-relink-row">
        <div>
          <bdi translate="no">#{row.asset} · {row.previous}</bdi>
          {row.conflict && <span className="ui-badge">{t("Same name, different content")}</span>}
          {!row.matches.length && !row.conflict && <span className="ui-badge">{t("No matching original")}</span>}
          {row.matches.length > 1 && <span className="ui-badge">{t("Multiple matches")}</span>}
        </div>
        {row.matches.length > 0 && <div>
          <select className="ui-select" aria-label={t("New original for {path}").replace("{path}", () => "#" + row.asset + " " + row.previous)}
            disabled={disabled} value={selection[row.asset] ?? ""}
            onChange={event => {
              const file = event.target.value;
              setSelection({ ...selection, [row.asset]: file });
              if (filter === "selected" && !file) selectedFilter.current?.focus();
            }}>
            <option value="">{t("Keep current reference")}</option>
            {row.matches.map(file => <option key={file} value={file} translate="no">{plan.files[file]}</option>)}
          </select>
          {selection[row.asset] && <bdi translate="no">→ {plan.files[Number(selection[row.asset])]}</bdi>}
        </div>}
      </div>)}
    </div>
    <div className="ui-toolbar">
      <div id={scope} role="status">
        {t("Changes · {shown} visible / {total} total")
          .replace("{shown}", String(shown)).replace("{total}", String(selected.length))}
        {hidden > 0 && <strong>{t("Hidden references included in this update · {count}").replace("{count}", String(hidden))}</strong>}
      </div>
      <button type="button" className="ui-button ui-button--primary" disabled={disabled || !selected.length}
        aria-describedby={scope} onClick={() => onApply(selected.map(({ asset }) => ({ asset, file: Number(selection[asset]) })))}>
        {t("Confirm reconnection") + " · " + selected.length}
      </button>
      <button type="button" className="ui-button" onClick={onCancel}>{t("Cancel")}</button>
    </div>
  </>;
}
