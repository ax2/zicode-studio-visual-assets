import { useId, useLayoutEffect, useRef, useState } from "react";
import { isImeComposing, t } from "@zicode/studio-sdk";
import { AssetTagPreview, previewTagChanges } from "./AssetTagPreview";

interface Props {
  assetId: number;
  name: string;
  tags: string[];
  disabled: boolean;
  onSave: (previous: string[], tags: string[]) => Promise<void>;
  onSaved: (restoreEditFocus: boolean) => void;
  onFilter: (tag: string) => void;
}

export function AssetTags({ assetId, name, tags, disabled, onSave, onSaved, onFilter }: Props) {
  const [draft, setDraft] = useState<{ previous: string[]; text: string } | null>(null);
  const [composing, setComposing] = useState(false);
  const previewId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const editing = draft !== null;

  useLayoutEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  useLayoutEffect(() => {
    if (editing || disabled || !restoreFocus.current) return;
    restoreFocus.current = false;
    const button = editButton.current;
    if (button && button.ownerDocument.activeElement === button.ownerDocument.body) button.focus();
  }, [editing, disabled]);

  function editorOwnsFocus() {
    const form = input.current?.form;
    if (!form) return false;
    const active = form.ownerDocument.activeElement;
    return form.contains(active) || active === form.ownerDocument.body;
  }

  function cancelEdit() {
    restoreFocus.current = editorOwnsFocus();
    setComposing(false);
    setDraft(null);
  }

  async function save(previous: string[], next: string[]) {
    setSaving(true);
    setError("");
    try {
      await onSave(previous, next);
      const restoreEditFocus = editorOwnsFocus();
      setDraft(null);
      onSaved(restoreEditFocus);
    } catch (reason) {
      const code = String(reason);
      setError(
        t(
          code.includes("visual_assets_tags_changed") ||
            code.includes("visual_assets_library_changed")
            ? "Tags changed elsewhere. Refresh before editing again."
            : code.includes("visual_assets_invalid_tags")
              ? "Use up to 16 tags, each at most 32 characters."
              : "Could not save tags. Try again.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }
  if (draft === null) {
    return (
      <div className="ui-toolbar">
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="ui-button ui-button--sm ui-button--ghost"
            disabled={disabled}
            onClick={() => onFilter(tag)}
          >
            {tag}
          </button>
        ))}
        <button
          ref={editButton}
          data-edit-asset-tags={assetId}
          type="button"
          className="ui-button ui-button--sm"
          disabled={disabled}
          aria-label={t("Edit tags for {name}").replace("{name}", () => name)}
          onClick={() => {
            setError("");
            setDraft({ previous: [...tags], text: tags.join(", ") });
          }}
        >
          {t("Edit tags")}
        </button>
      </div>
    );
  }
  const preview = previewTagChanges(draft.previous, draft.text);
  const blocked = disabled || saving || composing || preview.invalid;
  return (
    <form
      className="visual-asset-tag-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) void save(draft.previous, preview.next);
      }}
    >
      <textarea
        ref={input}
        className="ui-textarea"
        rows={2}
        aria-label={t("Tags separated by commas")}
        placeholder={t("Tags separated by commas")}
        aria-describedby={previewId}
        aria-invalid={!composing && preview.invalid}
        value={draft.text}
        maxLength={16 * (32 * 2 + 2)}
        disabled={saving}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || isImeComposing(event.nativeEvent, composing)) return;
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          if (!event.repeat && !blocked) event.currentTarget.form?.requestSubmit();
        }}
        onChange={(event) => setDraft({ ...draft, text: event.target.value })}
      />
      <div id={previewId} role="status" aria-atomic="true">
        {composing ? t("Finish typing to review tag changes.") : <AssetTagPreview preview={preview} />}
      </div>
      <div className="ui-toolbar">
        <button type="submit" className="ui-button ui-button--sm ui-button--primary" disabled={blocked}>
          {t("Save tags")}
        </button>
        <button type="button" className="ui-button ui-button--sm" disabled={saving} onClick={cancelEdit}>
          {t("Cancel")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
