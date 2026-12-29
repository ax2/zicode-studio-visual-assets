import { useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import { type StyleInput, strengthDescriptions, stylePresets } from "./style-presets";

type PresetText = Partial<Record<StyleInput["preset"], string>>;

export function StyleFields({
  value,
  description,
  disabled,
  onChange,
}: {
  value: StyleInput;
  description: string;
  disabled: boolean;
  onChange: (value: StyleInput, description: string) => void;
}) {
  // The workspace owns the active text and invalidates its plan through onChange.
  // Only switching away snapshots that text. Both maps expire with this page.
  const drafts = useRef<PresetText>({});
  const [beforeReset, setBeforeReset] = useState<PresetText>({});
  const undo = beforeReset[value.preset];
  const initial = t(stylePresets.find(preset => preset.id === value.preset)?.description ?? "");
  const custom = value.preset === "custom";

  function edit(text: string, previous?: string) {
    if (previous !== undefined || undo !== undefined) {
      setBeforeReset(entries => ({ ...entries, [value.preset]: previous }));
    }
    onChange(value, text);
  }

  return (
    <fieldset className="ui-card visual-assets-style" disabled={disabled}>
      <legend>{t("Style and preserved content")}</legend>
      <label>
        {t("Style preset")}
        <select
          className="ui-select"
          value={value.preset}
          onChange={(event) => {
            const preset = stylePresets.find((entry) => entry.id === event.target.value);
            if (!preset || preset.id === value.preset) return;
            drafts.current[value.preset] = description;
            onChange(
              { ...value, preset: preset.id, revision: preset.revision },
              drafts.current[preset.id] ?? t(preset.description),
            );
          }}
        >
          {stylePresets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {t(preset.title)} · v{preset.revision}
            </option>
          ))}
        </select>
      </label>
      <p className="ui-muted">
        {t("Each preset keeps its draft until you leave this page. Strength and content to preserve are shared.")}
      </p>
      <label>
        {t("Style description")}
        <textarea
          className="ui-textarea"
          rows={4}
          maxLength={4000}
          value={description}
          onChange={(event) => edit(event.target.value)}
        />
      </label>
      <div className="ui-toolbar">
        <span className="ui-muted" role="status">
          {!description.trim()
            ? t("Enter a style description before review.")
            : description === initial ? t("Default style description") : t("Edited style description")}
        </span>
        <button
          type="button"
          className="ui-button ui-button--sm"
          disabled={undo === undefined && description === initial}
          onClick={() => undo === undefined ? edit(initial, description) : edit(undo)}
        >
          {undo !== undefined
            ? custom ? t("Undo clearing the custom description") : t("Undo description reset")
            : custom ? t("Clear custom description") : t("Restore default description")}
        </button>
      </div>
      <label>
        {t("Style strength")}
        <select
          className="ui-select"
          value={value.strength}
          onChange={(event) => {
            const strength = event.target.value;
            if (strength === "subtle" || strength === "balanced" || strength === "bold")
              onChange({ ...value, strength }, description);
          }}
        >
          <option value="subtle">{t("Subtle")}</option>
          <option value="balanced">{t("Balanced")}</option>
          <option value="bold">{t("Bold")}</option>
        </select>
      </label>
      <p>{t(strengthDescriptions[value.strength])}</p>
      <p>
        {t(
          "Strength is expressed in the prompt, not a native model slider. Results vary by model; review preserved details before saving.",
        )}
      </p>
      <label>
        {t("Content to preserve")}
        <textarea
          className="ui-textarea"
          maxLength={2000}
          value={value.preserve}
          onChange={(event) => onChange({ ...value, preserve: event.target.value }, description)}
        />
      </label>
    </fieldset>
  );
}

export function StyleSummary({ value }: { value: StyleInput }) {
  return (
    <dl>
      <dt>{t("Style preset")}</dt>
      <dd>
        {t(stylePresets.find((preset) => preset.id === value.preset)?.title ?? value.preset)} · v
        {value.revision}
      </dd>
      <dt>{t("Style strength")}</dt>
      <dd>{t(strengthDescriptions[value.strength])}</dd>
      <dt>{t("Content to preserve")}</dt>
      <dd>{value.preserve}</dd>
    </dl>
  );
}
