import { useCallback, useEffect, useRef, useState } from "react";
import { t, type StudioModelList, type StudioModels } from "@zicode/studio-sdk";

type Result = { url: string; loaded: boolean; revision: string; fingerprint: string };

// The optional image service accepts only a reviewed prompt. Edits and reference
// images keep their own native permissions and task history.
export function StudioImage({ models, settingsOpen = false }: { models: StudioModels; settingsOpen?: boolean }) {
  const [route, setRoute] = useState<StudioModelList>();
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++generation.current;
    setRoute(undefined);
    setError("");
    try {
      const next = await models.load();
      if (id !== generation.current) return;
      setRoute(next);
      setResult(previous => previous?.revision === next.revision &&
        previous.fingerprint === next.effective?.fingerprint ? previous : undefined);
    } catch {
      if (id === generation.current) setError(t("Image model unavailable."));
    }
  }, [models]);

  useEffect(() => {
    if (!settingsOpen && !active.current) void refresh();
    return () => { generation.current++; };
  }, [refresh, settingsOpen]);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  const model = route?.effective;
  const available = model?.fingerprint && route?.revision && (!model.kind || model.kind === "image");
  const label = available && model
    ? [model.alias || model.name, model.provider + " / " + model.modelId].join(" · ")
    : t("Choose an image model");

  function invalidImage() {
    setResult(undefined);
    setError(t("No valid image. Refresh and check the model."));
  }

  async function renderImage() {
    if (!available || !route || !model || active.current || !prompt.trim()) return;
    if (!window.confirm([t("Send this prompt to generate one image? Fees may apply."), label, prompt].join("\n\n"))) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const reply = await models.request({
        revision: route.revision, fingerprint: model.fingerprint, confirmed: true, prompt, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (reply.model.fingerprint !== model.fingerprint || reply.model.provider !== model.provider ||
        reply.model.modelId !== model.modelId || typeof reply.text !== "string" || reply.text.length > 12 * 1024 * 1024 ||
        !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(reply.text)) {
        invalidImage();
        return;
      }
      setResult({ url: reply.text, loaded: false, revision: route.revision, fingerprint: model.fingerprint });
    } catch {
      if (!controller.signal.aborted) invalidImage();
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="ui-card visual-studio-image">
      <h3>{t("Generate with an image alias")}</h3>
      <p translate="no">{label}</p>
      <label>
        {t("Image prompt")}
        <textarea className="ui-textarea" value={prompt} maxLength={4000} disabled={busy}
          onChange={event => { setPrompt(event.currentTarget.value); setResult(undefined); setError(""); }} />
      </label>
      <div className="ui-toolbar">
        <button type="button" className="ui-button ui-button--primary" disabled={!available || !prompt.trim() || busy}
          onClick={() => void renderImage()}>{t("Review and generate")}</button>
        <button type="button" className="ui-button" disabled={busy} onClick={() => {
          try { models.openSettings(); }
          catch { setError(t("Image model unavailable.")); }
        }}>{t("Model settings")}</button>
        <button type="button" className="ui-button" onClick={() => void refresh()} disabled={busy}>{t("Refresh selection")}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {available && result && (
        <figure>
          <img src={result.url} alt={t("Generated result")} width="320"
            onLoad={() => setResult({ ...result, loaded: true })} onError={invalidImage} />
          {result.loaded && <figcaption><a href={result.url} download="studio.png">{t("Download PNG")}</a></figcaption>}
        </figure>
      )}
    </section>
  );
}
