import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import { referenceMessage } from "./ReferenceSource";

export type Copy = {
  id: number;
  name: string;
  location: string;
  labels: string[];
  problem: string | null;
};
export type Report = { groups: Copy[][]; unavailable: Copy[] };

function normalize(value: string) {
  return value.toLowerCase().replaceAll("\\", "/");
}

// Match all conditions on one copy. Partition before applying either display limit
// so a hit beyond the first 50 is visible next to the rest of its group.
function filterGroups(groups: Copy[][], text: string, availability: string) {
  const query = normalize(text.trim());
  if (!query && !availability) return { groups: groups.map(copies => ({ id: copies[0].id, copies })) };

  const hits = new Set<Copy>();
  const results: { id: number; copies: Copy[] }[] = [];
  let entries = 0;
  for (const group of groups) {
    const matched: Copy[] = [];
    const others: Copy[] = [];
    for (const copy of group) {
      const status = copy.problem ? "unavailable" : "available";
      if ((!availability || status === availability) &&
          (!query || [copy.name, copy.location, ...copy.labels].some(value => normalize(value).includes(query)))) {
        hits.add(copy);
        matched.push(copy);
      } else {
        others.push(copy);
      }
    }
    if (matched.length) {
      // The first match changes as filters change. Keep the original group identity.
      results.push({ id: group[0].id, copies: matched.concat(others) });
      entries += group.length;
    }
  }
  return { groups: results, hits, entries };
}

function Copies({ items, title, hits }: { items: Copy[]; title: string; hits?: Set<Copy> }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(50);
  const list = useRef<HTMLUListElement>(null);
  const previousItems = useRef(items);

  // Reordered matches start at the top. Expanding more copies keeps the current position.
  useLayoutEffect(() => {
    if (list.current && previousItems.current !== items) list.current.scrollTop = 0;
    previousItems.current = items;
  }, [items]);

  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <bdi>{title}</bdi>
      </summary>
      {open && (
        <ul ref={list} className="asset-copy-list">
          {items.slice(0, limit).map((copy) => (
            <li key={copy.id}>
              <div>
                {hits && (hits.has(copy)
                  ? <span className="ui-badge">{t("Matched copy")}</span>
                  : <span className="ui-muted">{t("Other copy (no match)")}</span>)}{" "}
                <strong>
                  <bdi>{copy.name}</bdi>
                </strong>{" "}
                · #{copy.id}
                <div>
                  <bdi>{copy.location}</bdi>
                </div>
                {copy.problem && (
                  <strong>
                    {t(referenceMessage(copy.problem, "The source image could not be opened."))}
                  </strong>
                )}
              </div>
              <div>{copy.labels.length ? copy.labels.join(" · ") : t("No annotations")}</div>
            </li>
          ))}
          {items.length > limit && (
            <li>
              <button type="button" className="ui-button" onClick={() => setLimit(limit + 50)}>
                {t("Show more copies")}
              </button>
            </li>
          )}
        </ul>
      )}
    </details>
  );
}

export function DuplicateReviewResults({ report, isolated }: { report: Report; isolated?: boolean }) {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState("");
  const [limit, setLimit] = useState(20);
  const { groups, hits, entries } = useMemo(
    () => filterGroups(report.groups, query, availability),
    [report, query, availability],
  );

  return (
    <>
      <div className="ui-toolbar asset-copy-filter">
        <input type="search" ref={search} className="ui-input" value={query}
          aria-label={t("Filename, path or tag")} placeholder={t("Filename, path or tag")}
          onChange={event => { setQuery(event.target.value); setLimit(20); }} />
        <select className="ui-select" aria-label={t("Copy availability")} value={availability}
          onChange={event => { setAvailability(event.target.value); setLimit(20); }}>
          <option value="">{t("All copy statuses")}</option>
          <option value="available">{t("Available copies")}</option>
          <option value="unavailable">{t("Unavailable copies")}</option>
        </select>
        <button type="button" className="ui-button" disabled={!query && !availability}
          onClick={() => {
            setQuery("");
            setAvailability("");
            setLimit(20);
            search.current?.focus();
          }}>
          {t("Clear report filters")}
        </button>
      </div>
      <div role="status">
        {hits && t("Groups · {groups} / Matching copies · {hits} / All copies in matching groups · {entries}")
          .replace("{groups}", String(groups.length))
          .replace("{hits}", String(hits.size))
          .replace("{entries}", String(entries))}
        {!groups.length && <p>{t("No duplicate groups match these filters.")}</p>}
      </div>
      {!hits && report.unavailable.length > 0 && (
        <Copies
          items={report.unavailable}
          title={(isolated ? t("Unavailable copies") : t("Unavailable originals")) + " · " + report.unavailable.length}
        />
      )}
      {groups.slice(0, limit).map(({ id, copies: group }) => (
        <Copies
          key={id}
          items={group}
          hits={hits}
          title={
            group[0].name +
            " · " +
            group.length +
            " · " +
            t("{count} annotated").replace(
              "{count}",
              String(group.filter((copy) => copy.labels.length).length),
            )
          }
        />
      ))}
      {groups.length > limit && (
        <button type="button" className="ui-button" onClick={() => setLimit(limit + 20)}>
          {t("Show more groups")}
        </button>
      )}
    </>
  );
}
