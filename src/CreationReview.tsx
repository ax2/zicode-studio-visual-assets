import { t } from "@zicode/studio-sdk";
import { GenerationSummary } from "./GenerationFields";
import type { OutfitPlan } from "./outfit-types";
import { StyleSummary } from "./StyleFields";

function CreationReferences({ plan, offline, isStyle }: {
  plan: OutfitPlan;
  offline: boolean;
  isStyle: boolean;
}) {
  if (!plan.references.length) {
    return <p>{offline ? t("This plan uses no reference images.") : t("No reference image will be uploaded.")}</p>;
  }

  function role(assetId: number) {
    if (assetId === plan.input.person)
      return isStyle || plan.input.generation ? t("Source image") : t("Person image");
    if (assetId === plan.input.clothing) return t("Clothing reference");
    return t("Reference image");
  }

  const title = offline ? t("Local references") : t("Images to upload");
  return (
    <>
      <h4>{title}</h4>
      <ul className="visual-assets-creation-references" aria-label={title}>
        {plan.references.map(({ assetId, name, sha256 }) => (
          <li key={assetId}>
            <div className="ui-toolbar">
              <strong>{role(assetId)}</strong>
              <span className="ui-badge">{t("Library asset #{id}").replace("{id}", String(assetId))}</span>
            </div>
            <bdi translate="no">{name}</bdi>
            <div className="ui-muted">
              {offline ? t("Thumbnail SHA-256") : t("Reference SHA-256")}
              <code translate="no" dir="ltr">{sha256}</code>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function CreationReview({
  plan,
  isStyle,
  busy,
  onSubmit,
  onCancel,
}: {
  plan: OutfitPlan;
  isStyle: boolean;
  busy: boolean;
  onSubmit?: () => void;
  onCancel: () => void;
}) {
  const generation = plan.input.generation;
  return (
    <section
      className="ui-card visual-assets-creation-review"
      aria-label={!onSubmit ? t("Offline plan preview") : t(
        generation
          ? "Confirm image generation"
          : isStyle
            ? "Confirm style generation"
            : "Confirm outfit generation",
      )}
    >
      {onSubmit ? (
        <p>{plan.settings.model} · {plan.settings.baseUrl}</p>
      ) : (
        <p>{t("Offline preview only. No uploads, model calls or image generation.")}</p>
      )}
      <CreationReferences plan={plan} offline={!onSubmit} isStyle={isStyle} />
      {generation ? (
        <GenerationSummary value={generation} />
      ) : (
        <p>
          {t("Image size")} · {plan.settings.size} · {t("Image quality")} · {plan.settings.quality}
        </p>
      )}
      {onSubmit && <p>
        {t(
          generation
            ? "One image. The request may take up to 180 seconds. Provider charges are not estimated."
            : "One PNG image. The request may take up to 180 seconds. Provider charges are not estimated.",
        )}
      </p>}
      {plan.input.style && <StyleSummary value={plan.input.style} />}
      <details>
        <summary>{t("Full image prompt")}</summary>
        <pre className="visual-assets-prompt">{plan.prompt}</pre>
      </details>
      <div className="ui-toolbar">
        {onSubmit && <button
          type="button"
          className="ui-button ui-button--primary"
          disabled={busy}
          onClick={onSubmit}
        >
          {t(
            generation
              ? generation.mode === "text"
                ? "Confirm and generate image"
                : "Confirm upload and generate image"
              : isStyle
                ? "Confirm upload and generate styled image"
                : "Confirm upload and generate outfit",
          )}
        </button>}
        <button type="button" className="ui-button" disabled={busy} onClick={onCancel}>
          {t("Cancel")}
        </button>
      </div>
    </section>
  );
}
