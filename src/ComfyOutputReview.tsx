import { useState } from "react";
import { t } from "@zicode/studio-sdk";
import { useAnimationReview } from "./useAnimationReview";
import type { CharacterRequest } from "./useCharacterRecords";

export interface ArchivedOutput {
  filename: string;
  assetId: number;
  revision: number;
  sha256: string | null;
}

export type OpenArchivedOutput = (attemptId: string, archived: ArchivedOutput, trigger: HTMLButtonElement) => void;

type Review = {
  attemptId: string;
  filename: string;
  sha256: string;
  base64: string;
};

type PreviewResponse = { token: string; review: Review; cancelled?: boolean };

export function useComfyOutputReview(
  request: CharacterRequest,
  onArchived: (attemptId: string, entry: ArchivedOutput) => void,
) {
  const send = (review: Record<string, unknown>) => request({ kind: "output", review });
  const cancel = (token: string) => send({ kind: "cancel", token });
  const [imageState, setImageState] = useState<"loading" | "loaded" | "broken">("loading");
  const review = useAnimationReview<Review>(
    {
      confirm: async (token, details) => {
        const { archived, cancelled } = (await send({ kind: "approve", token })) as {
          archived: ArchivedOutput;
          cancelled?: boolean;
        };
        if (cancelled || archived?.filename !== details.filename || archived.sha256 !== details.sha256 ||
          !Number.isSafeInteger(archived.assetId) || archived.assetId <= 0 ||
          !Number.isSafeInteger(archived.revision) || archived.revision <= 0) {
          throw Error("Unverified generation archive");
        }
        onArchived(details.attemptId, archived);
      },
      cancel,
    },
    response => {
      const { token, review } = response as PreviewResponse;
      return { token, details: review };
    },
    "Could not preview this generated image.",
    "Could not archive the image. Preview it again before approving.",
  );
  return {
    busy: review.busy,
    review: review.review,
    error: imageState === "broken" ? t("Could not preview this generated image.") : review.error,
    loaded: imageState === "loaded",
    onLoad: () => setImageState("loaded"),
    onError: () => {
      setImageState("broken");
      void review.finish(false);
    },
    finish: (approve: boolean) => {
      if (!approve || imageState === "loaded") return review.finish(approve);
    },
    preview: (id: string, filename: string) => review.plan(async () => {
      setImageState("loading");
      const result = await send({ kind: "preview", id, filename }) as PreviewResponse;
      const { token, review: image } = result;
      if (typeof token !== "string" || !token.trim()) throw Error("Missing output ticket");
      if (result.cancelled || image?.attemptId !== id || image.filename !== filename ||
        typeof image.base64 !== "string" || !image.base64 || typeof image.sha256 !== "string" || !image.sha256.trim()) {
        await cancel(token);
        throw Error("Invalid generation output preview");
      }
      return result;
    }),
  };
}

export function ComfyOutputs({
  attemptId,
  files,
  archived,
  control,
  disabled,
  onOpenArchived,
}: {
  attemptId: string;
  files: { filename: string }[];
  archived: ArchivedOutput[];
  control: ReturnType<typeof useComfyOutputReview>;
  disabled: boolean;
  onOpenArchived?: OpenArchivedOutput;
}) {
  const review = control.review?.attemptId === attemptId ? control.review : undefined;
  return (
    <ul>
      {files.map(({ filename }) => {
        const saved = archived.find((entry) => entry.filename === filename);
        return (
          <li key={filename} className="visual-assets-backup-path">
            <p>{filename}</p>
            {saved ? (
              <div className="ui-toolbar">
                <span>{t("Archived in visual library")} · #{saved.assetId}</span>
                {onOpenArchived && (
                  <button
                    type="button"
                    className="ui-button ui-button--secondary"
                    disabled={disabled || control.busy || !!control.review}
                    onClick={(event) => onOpenArchived(attemptId, saved, event.currentTarget)}
                  >
                    {t("Open in library")}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="ui-button"
                disabled={disabled || control.busy || !!control.review}
                onClick={() => void control.preview(attemptId, filename)}
              >
                {t("Preview generated image")}
              </button>
            )}
            {review?.filename === filename && (
              <div className="ui-card visual-assets-output-review">
                <img alt={filename} src={`data:image/png;base64,${review.base64}`}
                  onLoad={control.onLoad} onError={control.onError} />
                <p>
                  SHA-256 · <code>{review.sha256}</code>
                </p>
                <div className="ui-toolbar">
                  <button
                    type="button"
                    className="ui-button ui-button--primary"
                    disabled={disabled || control.busy || !control.loaded}
                    onClick={() => void control.finish(true)}
                  >
                    {t("Approve and archive image")}
                  </button>
                  <button
                    type="button"
                    className="ui-button"
                    onClick={() => void control.finish(false)}
                  >
                    {t("Cancel")}
                  </button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
