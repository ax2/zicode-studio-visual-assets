import { useState } from "react";
import { t } from "@zicode/studio-sdk";
import type { ImageCapabilities } from "./generation-types";
import { ImageCapabilitySettings } from "./ImageCapabilitySettings";
import { SavedImageModels } from "./SavedImageModels";
import { type CreationRequest, type ImageSettings, outfitError } from "./outfit-types";
export function ImageModelSettings({
  settings,
  configured,
  request,
  disabled,
  onSaved,
  onBusyChange,
  onEdit,
}: {
  settings: ImageSettings;
  configured: boolean;
  request: CreationRequest;
  disabled: boolean;
  onSaved: (value: {
    settings: ImageSettings;
    credentialConfigured: boolean;
    capabilities?: ImageCapabilities;
  }) => void;
  onBusyChange: (busy: boolean) => void;
  onEdit: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [manualSaveVersion, setManualSaveVersion] = useState(0);
  const pendingKey = draft.requiresKey ? key : "";
  async function save() {
    if (busy || disabled) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setSaved(false);
    try {
      const value = (await request({
        kind: "saveSettings",
        settings: draft,
        apiKey: pendingKey || null,
      })) as {
        settings: ImageSettings;
        credentialConfigured: boolean;
        capabilities?: ImageCapabilities;
      };
      if (!value?.settings || typeof value.credentialConfigured !== "boolean") throw Error("invalid_settings");
      setDraft(value.settings);
      setKey("");
      setSaved(true);
      onSaved(value);
      setManualSaveVersion(version => version + 1);
    } catch (reason) {
      setError(t(outfitError(reason)));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <section className="ui-card visual-image-settings">
      <h3>{t("Image model settings")}</h3>
      <p>
        {t(
          "Use an OpenAI Images-compatible endpoint. Availability depends on the provider and model.",
        )}
      </p>
      <form
        onChange={() => {
          setSaved(false);
          onEdit();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={disabled || busy}>
          <label>
            {t("Image API base URL")}
            <input
              className="ui-input"
              required
              type="url"
              maxLength={2048}
              value={draft.baseUrl}
              onChange={(event) => {
                setKey("");
                setDraft({ ...draft, baseUrl: event.target.value, capabilityProfile: undefined });
              }}
            />
          </label>
          <label>
            {t("Image model ID")}
            <input
              className="ui-input"
              required
              maxLength={256}
              value={draft.model}
              onChange={(event) =>
                setDraft({ ...draft, model: event.target.value, capabilityProfile: undefined })
              }
              placeholder="gpt-image-2.6-sunburst"
            />
          </label>
          <ImageCapabilitySettings
            value={draft.capabilityProfile}
            onChange={(value) => setDraft({ ...draft, capabilityProfile: value })}
          />
          <label>
            <input
              type="checkbox"
              checked={draft.requiresKey}
              onChange={(event) => {
                if (!event.target.checked) setKey("");
                setDraft({ ...draft, requiresKey: event.target.checked });
              }}
            />
            {t("Endpoint requires an API key")}
          </label>
          {draft.requiresKey && (
            <label>
              {t("API key (stored on this computer)")}
              <input
                className="ui-input"
                type="password"
                autoComplete="off"
                value={key}
                onChange={(event) => setKey(event.target.value)}
              />
            </label>
          )}
          {draft.requiresKey && (
            <p>
              {t(
                draft.baseUrl !== settings.baseUrl
                  ? "A different endpoint needs its own API key."
                  : configured
                    ? "A key is configured for this endpoint."
                    : "No key is configured for this endpoint.",
              )}
            </p>
          )}
          <div className="visual-image-defaults">
              <label>
                {t("Image size")}
                <select
                  className="ui-select"
                  value={draft.size}
                  onChange={(event) => setDraft({ ...draft, size: event.target.value })}
                >
                  {["auto", "1024x1024", "1536x1024", "1024x1536"].map((size) => (
                    <option key={size} value={size}>
                      {size === "auto" ? t("Automatic") : size}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Image quality")}
                <select
                  className="ui-select"
                  value={draft.quality}
                  onChange={(event) => setDraft({ ...draft, quality: event.target.value })}
                >
                  {[
                    ["auto", "Automatic"],
                    ["low", "Low"],
                    ["medium", "Medium"],
                    ["high", "High"],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </label>
          </div>
          <button type="submit" className="ui-button" disabled={!draft.model.trim()}>
            {t("Save image model settings")}
          </button>
        </fieldset>
      </form>
      {saved && <p role="status">{t("Image model settings saved.")}</p>}
      {error && <p role="alert">{error}</p>}
      <SavedImageModels key={manualSaveVersion} settings={draft} apiKey={pendingKey} request={request} disabled={disabled || busy}
        onEdit={onEdit} onBusyChange={onBusyChange} onSaved={value => {
          setDraft(value.settings); setKey(""); setSaved(true); setError(""); onSaved(value);
        }} />
    </section>
  );
}
