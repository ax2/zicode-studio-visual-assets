import { useLayoutEffect, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import type { Invoke } from "./AssetLibrary";
import { ReferenceRelinkReview, type Plan, type Choice } from "./ReferenceRelinkReview";

type Props = {
  invoke: Invoke;
  workspaceId: string;
  libraryId: string;
  assets: { id: number; digest?: string; referenced?: boolean; archivedReference?: boolean }[];
  disabled: boolean;
  onUpdated: (count: number) => void;
};

// A preview can omit unavailable targets, but cannot add targets or offer
// ambiguous choices. Validate the complete batch before showing any paths.
function validPreview(plan: Plan, assets: Props["assets"]) {
  if (!Array.isArray(plan.files) || !Array.isArray(plan.rows)) return false;
  const remaining = new Set(assets.map(asset => asset.id));
  for (const row of plan.rows) {
    if (!row || !remaining.delete(row.asset) || typeof row.previous !== "string" || !row.previous.trim()) return false;
    if (row.conflict !== undefined && typeof row.conflict !== "boolean") return false;
    if (!Array.isArray(row.matches) || new Set(row.matches).size !== row.matches.length) return false;
    for (const index of row.matches) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= plan.files.length) return false;
      const path = plan.files[index];
      if (typeof path !== "string" || !path.trim()) return false;
    }
  }
  return true;
}

export function ReferenceRelink({ assets, ...props }: Props) {
  const targets = assets.filter(item => item.referenced && !item.archivedReference);
  if (!targets.length) return null;
  const scope = JSON.stringify([props.workspaceId, props.libraryId, targets.map(item => [item.id, item.digest])]);

  return <details className="visual-assets-relink">
    <summary>{t("Reconnect multiple originals")}</summary>
    <p>{t("Choose a folder and up to 16 images. Compare their contents with references on this page. Originals stay unchanged.")}</p>
    <RelinkSession key={scope} {...props} assets={targets} />
  </details>;
}

function RelinkSession({ invoke, workspaceId, libraryId, assets, disabled, onUpdated }: Props) {
  const [plan, setPlan] = useState<Plan>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const discard = useRef<() => void>(undefined);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      discard.current?.();
      discard.current = undefined;
    };
  }, []);

  async function request(action: object) {
    return await invoke("visual_assets_control", {
      workspaceId, request: { kind: "relinkReferences", libraryId, action },
    }) as Plan & { cancelled?: boolean; updated?: number };
  }

  async function run(operation: "preview" | "cancel" | "apply", choices: Choice[] = []) {
    if (!active.current || pending) return;
    const action = operation === "preview" ? { operation, assets: assets.map(item => item.id) }
      : { operation, token: plan?.token, ...(operation === "apply" && { choices }) };
    // An explicit apply or cancel consumes the ticket even when its reply is late.
    discard.current = undefined;
    setPending(true);
    setFailed(false);
    setPlan(undefined);
    try {
      const result = await request(action);
      if (operation === "preview" && !result.cancelled) {
        if (typeof result.token !== "string" || !result.token.trim()) throw Error("missing preview token");
        const release = () => void request({ operation: "cancel", token: result.token }).catch(() => {});
        if (!active.current) return release();
        if (!validPreview(result, assets)) {
          release();
          throw Error("invalid reference preview");
        }
        discard.current = release;
        setPlan(result);
      }
      if (operation === "apply" && active.current) {
        if (result.cancelled || result.updated !== choices.length) throw Error("unconfirmed reconnection");
        onUpdated(choices.length);
      }
    } catch {
      if (active.current) setFailed(operation !== "cancel");
    } finally {
      if (active.current) setPending(false);
    }
  }

  return <>
    {failed && <p role="alert">{t("Could not verify the references. Refresh the library and choose the images again.")}</p>}
    {pending && <p role="status">{t("Checking references…")}</p>}
    {!plan && !pending && <button type="button" className="ui-button" disabled={disabled}
      onClick={() => void run("preview")}>{t("Choose replacement images")}</button>}
    {plan && <ReferenceRelinkReview plan={plan} disabled={disabled}
      onApply={choices => void run("apply", choices)}
      onCancel={() => void run("cancel")} />}
  </>;
}
