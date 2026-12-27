import { useState } from "react";
import { t } from "@zicode/studio-sdk";
import { CollectionSearch, useCollectionFilter } from "./CollectionSearch";

export interface Collection {
  id: string;
  name: string;
}

export type CollectionEdit =
  | { kind: "create"; name: string }
  | { kind: "rename"; id: string; previous: string; name: string }
  | { kind: "delete"; id: string; previous: string }
  | { kind: "membership"; id: string; assetId: number; member: boolean };

function editError(reason: unknown) {
  const code = String(reason);
  if (code.includes("visual_assets_collection_name_used"))
    return t("A collection already has that name.");
  if (code.includes("visual_assets_invalid_collection_name"))
    return t("Enter a collection name of up to 64 characters.");
  if (
    code.includes("visual_assets_collection_changed") ||
    code.includes("visual_assets_library_changed")
  ) {
    return t("The collection changed. Refresh and try again.");
  }
  return t("Could not save the collection change.");
}

interface ToolbarProps {
  collections: Collection[];
  selected: string;
  disabled: boolean;
  onSelect: (id: string) => void;
  onEdit: (edit: CollectionEdit) => Promise<void>;
}

export function CollectionToolbar({
  collections,
  selected,
  disabled,
  onSelect,
  onEdit,
}: ToolbarProps) {
  const filter = useCollectionFilter(collections, selected);
  const current = filter.target;
  const [mode, setMode] = useState<
    { kind: "create" } | { kind: "rename" | "delete"; target: Collection } | null
  >(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const unavailable = disabled || saving;
  const editBlocked = unavailable || !!(mode && mode.kind !== "create" &&
    (current?.id !== mode.target.id || current.name !== mode.target.name));

  async function save() {
    if (editBlocked || !mode) return;
    const name = draft.trim();
    let edit: CollectionEdit;
    if (mode.kind === "create" && name) edit = { kind: "create", name };
    else if (mode.kind === "rename" && name)
      edit = { kind: "rename", id: mode.target.id, previous: mode.target.name, name };
    else if (mode.kind === "delete")
      edit = { kind: "delete", id: mode.target.id, previous: mode.target.name };
    else return;
    setSaving(true);
    setError("");
    try {
      await onEdit(edit);
      setMode(null);
    } catch (reason) {
      setError(editError(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="visual-assets-collections" aria-label={t("Collections")}>
      {collections.length > 0 && <CollectionSearch filter={filter} disabled={unavailable} />}
      <div className="ui-toolbar">
        <select
          ref={filter.select}
          className="ui-select"
          aria-label={t("Filter by collection")}
          value={selected}
          disabled={unavailable || !filter.results.length}
          onChange={(event) => {
            setMode(null);
            setError("");
            onSelect(event.target.value);
          }}
        >
          <option value="">{t("All images")}</option>
          {filter.hidden && <option value={selected} disabled>{t("Selected collection hidden")}</option>}
          {filter.results.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ui-button"
          disabled={unavailable}
          onClick={() => {
            setError("");
            setDraft("");
            setMode({ kind: "create" });
          }}
        >
          {t("New collection")}
        </button>
        {current && (
          <>
            <button
              type="button"
              className="ui-button"
              disabled={unavailable}
              onClick={() => {
                setError("");
                setDraft(current.name);
                setMode({ kind: "rename", target: current });
              }}
            >
              {t("Rename collection")}
            </button>
            <button
              type="button"
              className="ui-button"
              disabled={unavailable}
              onClick={() => {
                setError("");
                setMode({ kind: "delete", target: current });
              }}
            >
              {t("Delete collection")}
            </button>
          </>
        )}
      </div>
      {mode && (
        <form
          className="ui-toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {mode.kind === "delete" ? (
            <p>
              {t("Delete {name} and its memberships?").replace("{name}", () => mode.target.name)}
            </p>
          ) : (
            <input
              className="ui-input"
              aria-label={t("Collection name")}
              value={draft}
              maxLength={128}
              disabled={editBlocked}
              onChange={(event) => setDraft(event.target.value)}
            />
          )}
          <button
            type="submit"
            className="ui-button"
            disabled={editBlocked || (mode.kind !== "delete" && !draft.trim())}
          >
            {t(mode.kind === "delete" ? "Confirm collection deletion" : "Save collection")}
          </button>
          <button
            type="button"
            className="ui-button"
            disabled={saving}
            onClick={() => setMode(null)}
          >
            {t("Cancel")}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function AssetCollectionPicker({
  collections,
  selected,
  memberships,
  name,
  assetId,
  disabled,
  onEdit,
}: {
  collections: Collection[];
  selected: string;
  memberships: string[];
  name: string;
  assetId: number;
  disabled: boolean;
  onEdit: ToolbarProps["onEdit"];
}) {
  const [id, setId] = useState(() => selected || memberships[0] || "");
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const filter = useCollectionFilter(collections, id, memberships);
  const member = memberships.includes(id);
  const unavailable = disabled || saving;
  if (!collections.length) return null;

  async function change() {
    if (unavailable || !filter.target) return;
    setSaving(true);
    setError("");
    try {
      await onEdit({ kind: "membership", id, assetId, member: !member });
    } catch (reason) {
      setError(editError(reason));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="visual-assets-collections">
      <button type="button" className="ui-button ui-button--ghost ui-button--sm"
        aria-label={t("Find collections for {name}").replace("{name}", () => name)}
        aria-expanded={searching} disabled={unavailable}
        onClick={() => {
          if (searching) filter.clear();
          setSearching(!searching);
        }}>
        <span aria-hidden="true">{searching ? "▾ " : "▸ "}</span>{t("Find collections")}
      </button>
      {searching && <CollectionSearch filter={filter} disabled={unavailable} assetName={name} />}
      <div className="ui-toolbar">
        <select
          ref={filter.select}
          className="ui-select"
          aria-label={t("Choose a collection for {name}").replace("{name}", () => name)}
          value={filter.hidden ? "" : id}
          disabled={unavailable || !filter.results.length}
          onChange={event => {
            setError("");
            setId(event.target.value);
          }}
        >
          <option value="">{filter.hidden ? t("Selected collection hidden") : t("Choose a collection")}</option>
          {filter.results.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
              {memberships.includes(entry.id) ? ` · ${t("In collection")}` : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ui-button ui-button--sm"
          disabled={unavailable || !filter.target}
          onClick={() => void change()}
        >
          {t(member ? "Remove from collection" : "Add to collection")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
