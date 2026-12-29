import type { Invoke } from "./VisualAssetsApp";

type PanelRequest = {
  libraryId: string;
  sceneId?: string;
  kind: "characters" | "generation" | "novelDrafts";
  action: Record<string, unknown>;
};

// A busy response does not establish that a write was rejected. Even a plan
// or an output preview can allocate a ticket, so only replay known reads.
function retryableRead({ kind, action }: PanelRequest) {
  if (typeof action.kind !== "string") return false;
  if (kind === "characters") {
    return ["list", "revisions", "referenceSets", "recipes", "recipeVersions", "recipeInputs"].includes(action.kind);
  }
  if (kind === "generation") return action.kind === "list";
  if (kind !== "novelDrafts") return false;
  const nested = (action.action as { kind?: unknown } | undefined)?.kind;
  if (action.kind === "watch") return nested === "status" || nested === "entries";
  if (action.kind === "modelJob") return nested === "history" || nested === "status";
  return ["list", "review", "notebooks", "chapters", "discover", "modelCatalog", "modelSource"].includes(action.kind);
}

export async function sendPanelRequest(invoke: Invoke, workspaceId: string, request: PanelRequest) {
  const send = () => invoke("visual_assets_control", { workspaceId, request });
  try {
    return await send();
  } catch (reason) {
    const code = reason instanceof Error ? reason.message : String(reason);
    if (code !== "visual_assets_busy" || !retryableRead(request)) throw reason;
    await new Promise((resolve) => setTimeout(resolve, 80));
    return send();
  }
}
