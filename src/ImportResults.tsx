import { useState } from "react";
import { t } from "@zicode/studio-sdk";

export type ImportItem = {
  name: string;
  position: number;
} & (
  | { status: "imported"; duplicateOf?: { id: number; name: string } }
  | { status: "failed" | "unconfirmed" | "notAttempted" }
);

const messages = {
  failed: "Could not import. Check the file and select it again to retry.",
  unconfirmed: "Import could not be confirmed. Check the library before retrying.",
  notAttempted: "Import stopped before this file. Select it again to retry.",
} as const;

const labels = {
  notices: "All import notices",
  failed: "Import failed",
  unconfirmed: "Import unconfirmed",
  notAttempted: "Not attempted",
  duplicate: "Imported duplicates",
  imported: "Imported without notices",
} as const;
type Filter = keyof typeof labels;

function describe(item: ImportItem) {
  if (item.status !== "imported") return t(messages[item.status]);
  const candidate = item.duplicateOf;
  if (!candidate) return "";
  return t("Same original as {name} (asset #{id}).").replace(
    /\{(name|id)\}/g,
    (_, key) => (key === "name" ? candidate.name : String(candidate.id)),
  );
}

export function ImportResults({ items, previous = false }: { items: ImportItem[]; previous?: boolean }) {
  const [choice, setChoice] = useState<{ batch: ImportItem[]; filter: Filter }>();
  // Some receipts count from zero. Check the whole batch before narrowing the list.
  const offset = items.some((item) => item.position === 0) ? 1 : 0;
  const rows = items
    .map((item) => ({
      item,
      kind: item.status === "imported" && item.duplicateOf ? ("duplicate" as const) : item.status,
    }))
    .sort((a, b) => a.item.position - b.item.position);
  const counts = { notices: 0, failed: 0, unconfirmed: 0, notAttempted: 0, duplicate: 0, imported: 0 };
  for (const { kind } of rows) counts[kind]++;
  counts.notices = rows.length - counts.imported;
  const notices = ["failed", "unconfirmed", "notAttempted", "duplicate"] as const;
  const filters: Filter[] = notices.filter((key) => counts[key] > 0);
  if (filters.length > 1) filters.unshift("notices");
  if (counts.imported) filters.push("imported");
  const active = choice?.batch === items ? choice.filter : filters[0];
  const visible = rows.filter(({ kind }) => active === "notices" ? kind !== "imported" : kind === active);
  const summary = t("Imported {count} of {total} images.")
    .replace("{count}", String(counts.imported + counts.duplicate))
    .replace("{total}", String(items.length));
  return (
    <section className="visual-import-results" aria-label={t("Image import results")}>
      {previous && <strong>{t("Previous import results")}</strong>}
      <p role="status">{summary}</p>
      {counts.notices > 0 && (
        <>
          {filters.length > 1 && (
            <div className="ui-toolbar" role="group" aria-label={t("Filter import results")}>
              {filters.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`ui-button ui-button--sm${active === key ? " ui-button--primary" : ""}`}
                  aria-pressed={active === key}
                  onClick={() => setChoice({ batch: items, filter: key })}
                >
                  {t(labels[key])} ({counts[key]})
                </button>
              ))}
            </div>
          )}
          <ul>
            {visible.map(({ item, kind }) => (
              <li key={item.position}>
                <strong>#{item.position + offset} · {t(labels[kind])}</strong>
                <span>{item.name}{kind !== "imported" && ` · ${describe(item)}`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
