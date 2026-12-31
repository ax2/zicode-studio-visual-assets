import { type ReactNode, useCallback, useEffect, useState } from "react";
import { t, type StudioModelList, type StudioModelRef, type StudioModels } from "@zicode/studio-sdk";

export type SettingsPage = {
  models?: StudioModels;
  showSharedSettings?: () => void;
  onBack: () => void;
};

function modelKey(model: StudioModelRef | null) {
  return model ? JSON.stringify([model.provider, model.modelId]) : "";
}

function StudioSelection({ models, disabled, onBusy }: {
  models: StudioModels;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [list, setList] = useState<StudioModelList>();
  const [choice, setChoice] = useState("");
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const display = useCallback((value: StudioModelList) => {
    setChoice(modelKey(value.selection));
    setList(value);
  }, []);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setSaved(false);
    if (revision > 0) setChoice("");
    setList(undefined);
    void models.load().then(value => {
      if (current) display(value);
    }).catch(() => {
      if (current) setError(t("Could not load Studio models. Refresh to try again."));
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [models, revision, display]);

  const model = list?.models.find(item => modelKey(item) === choice);
  const local = list?.effective?.provider === "app-local" ? list.effective : null;
  const unavailable = choice !== "" && !model && choice !== modelKey(local);
  const canApply = list && !disabled && !unavailable && choice !== modelKey(list.selection);
  async function apply() {
    if (!list || !canApply) return;
    onBusy(true);
    setError("");
    setSaved(false);
    try {
      const ref = model ? { provider: model.provider, modelId: model.modelId } : null;
      const result = await models.select(ref, list.revision);
      if (result.selection === undefined || modelKey(result.selection) !== choice) throw Error("Unexpected selection");
      display(result);
      setSaved(true);
    } catch {
      setList(undefined);
      setError(t("Could not confirm the Studio model selection. Refresh before choosing again."));
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      {loading && <p role="status">{t("Loading…")}</p>}
      {list && (
        <>
          <p>{t("Effective model")} · <strong translate="no">{list.effective
            ? [list.effective.alias,list.effective.provider + " / " + list.effective.modelId].filter(Boolean).join(" · ") : t("Unavailable")}</strong></p>
          <label>
            {t("Model for Visual assets")}
            <select className="ui-select" value={choice} disabled={disabled}
              onChange={event => { setChoice(event.target.value); setSaved(false); }}>
              <option value="">{t("Follow Studio default")}</option>
              {local && <option disabled value={modelKey(local)}>{local.name}</option>}
              {unavailable && <option disabled value={choice}>{t("Unavailable")} · {list.selection?.modelId}</option>}
              {list.models.map(model => (
                <option key={modelKey(model)} value={modelKey(model)} translate="no">
                  {model.provider} / {model.name} · {model.modelId}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="ui-toolbar">
        {list && <button type="button" className="ui-button ui-button--primary"
          disabled={!canApply} onClick={() => void apply()}>
          {t("Apply selection")}
        </button>}
        <button type="button" className="ui-button" disabled={disabled || loading}
          onClick={() => setRevision(value => value + 1)}>{t("Refresh models")}</button>
        <button type="button" className="ui-button" disabled={disabled}
          title={document.documentElement.lang.startsWith("zh")?"别名与独立配置":"Aliases and local models"}
          onClick={() => {
            try { models.openSettings(); }
            catch { setError(t("Open Settings → Models in Studio to manage providers.")); }
          }}>{t("Open Studio model settings")}</button>
      </div>
      {saved && <p role="status">{t("Studio model selection saved.")}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function VisualSettings({ page, isolated, busy, dirty, children }: {
  page: SettingsPage;
  isolated?: boolean;
  busy: boolean;
  dirty: boolean;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const blocked = busy || saving;
  return (
    <section className="visual-settings" aria-label={t("Settings")}>
      <header className="visual-assets-masthead">
        <h2>{t("Settings")}</h2>
        <button type="button" className="ui-button" disabled={blocked}
          onClick={() => dirty ? setDiscard(true) : page.onBack()}>{t("Back")}</button>
        {discard && dirty && <div className="ui-card" role="alert">
          <p>{t("Discard unsaved image model changes?")}</p>
          <div className="ui-toolbar">
            <button type="button" className="ui-button" onClick={() => setDiscard(false)}>{t("Keep editing")}</button>
            <button type="button" className="ui-button" disabled={blocked} onClick={page.onBack}>{t("Discard and go back")}</button>
          </div>
        </div>}
      </header>
      <section className="ui-card visual-settings-shared">
        <h3>{t("Studio shared model")}</h3>
        {!isolated && <p>{t("Text and image choices are separate. Advanced image jobs keep their own service.")}</p>}
        {isolated ? <>
          <p>{t("Choose a Studio alias or configure this app independently.")}</p>
          {page.showSharedSettings && <button className="ui-button" type="button" onClick={page.showSharedSettings}>
            {t("View Studio settings")}</button>}
        </> : page.models ? (
          <StudioSelection models={page.models} disabled={blocked || dirty} onBusy={setSaving} />
        ) : <p>{t("Open Settings → Models in Studio to manage providers.")}</p>}
      </section>
      {isolated ? <section className="ui-card visual-settings-shared">
        <h3>{t("Image model settings")}</h3>
        <p>{t("Select an image alias for text to image. Advanced jobs require the desktop.")}</p>
      </section> : <fieldset disabled={saving} onChange={() => setDiscard(false)}>{children}</fieldset>}
    </section>
  );
}
