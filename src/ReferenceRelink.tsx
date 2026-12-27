import { useState } from "react";
import { t } from "@zicode/studio-sdk";
import type { Invoke } from "./AssetLibrary";
import { ReferenceRelinkReview, type Plan, type Choice } from "./ReferenceRelinkReview";

type Props = {
  invoke: Invoke;
  workspaceId: string;
  libraryId: string;
  assets: { id: number; referenced?: boolean; archivedReference?: boolean }[];
  disabled: boolean;
  onUpdated: (count: number) => void;
};

export function ReferenceRelink({ invoke, workspaceId, libraryId, assets, disabled, onUpdated }: Props) {
  const [plan, setPlan] = useState<Plan>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const ids = assets.filter(item => item.referenced && !item.archivedReference).map(item => item.id);
  if (!ids.length) return null;

  async function run(operation: "preview" | "cancel" | "apply", choices: Choice[] = []) {
    const action = operation === "preview" ? { operation, assets: ids }
      : { operation, token: plan?.token, ...(operation === "apply" && { choices }) };
    setPending(true);
    setFailed(false);
    setPlan(undefined);
    try {
      const result = await invoke("visual_assets_control", {
        workspaceId, request: { kind: "relinkReferences", libraryId, action },
      }) as Plan & { cancelled?: boolean; updated?: number };
      if (operation === "preview" && !result.cancelled) setPlan(result);
      if (operation === "apply") {
        if (result.updated !== choices.length) throw Error("unexpected count");
        onUpdated(choices.length);
      }
    } catch {
      setFailed(operation !== "cancel");
    } finally {
      setPending(false);
    }
  }

  return <details className="visual-assets-relink">
    <summary>{t("Reconnect multiple originals")}</summary>
    <p>{t("Choose a folder and up to 16 images. Compare their contents with references on this page. Originals stay unchanged.")}</p>
    {failed && <p role="alert">{t("Could not verify the references. Refresh the library and choose the images again.")}</p>}
    {pending && <p role="status">{t("Checking references…")}</p>}
    {!plan && !pending && <button type="button" className="ui-button" disabled={disabled}
      onClick={() => void run("preview")}>{t("Choose replacement images")}</button>}
    {plan && <ReferenceRelinkReview plan={plan} disabled={disabled}
      onApply={choices => void run("apply", choices)}
      onCancel={() => void run("cancel")} />}
  </details>;
}
