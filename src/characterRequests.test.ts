import { afterEach, expect, it, vi } from "vitest";
import { sendPanelRequest } from "./characterRequests";

afterEach(() => vi.useRealTimers());

type Request = Parameters<typeof sendPanelRequest>[2];
function actions(kind: Request["kind"], names: string[], nested?: string): Request[] {
  return names.map(name => ({
    kind, libraryId: "sandbox", sceneId: "scene",
    action: nested ? { kind: nested, action: { kind: name } } : { kind: name },
  }));
}

it.each([
  ...actions("characters", ["create", "append", "approveReferences", "createRecipe", "appendRecipe", "other"]),
  ...actions("generation", ["plan", "confirm", "cancel", "refresh", "unknown"]),
  ...["approve", "cancel", "preview", "list"].map(kind => ({
    kind: "generation" as const, libraryId: "sandbox", action: { kind: "output", review: { kind } },
  })),
  ...actions("novelDrafts", ["save", "approve", "preview", "modelPreview", "unknown", "watch", "modelJob"]),
  ...actions("novelDrafts", ["start", "pause", "other"], "watch"),
  ...actions("novelDrafts", ["submit", "cancel", "adopt", "other"], "modelJob"),
])("never resends a mutation, ticket or unknown action on busy %j", async request => {
  const busy = Error("visual_assets_busy");
  const invoke = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue("unexpected replay");
  await expect(sendPanelRequest(invoke, "editor", request)).rejects.toBe(busy);
  expect(invoke).toHaveBeenCalledTimes(1);
});

it.each([
  ...actions("characters", ["list", "revisions", "referenceSets", "recipes", "recipeVersions", "recipeInputs"]),
  ...actions("generation", ["list"]),
  ...actions("novelDrafts", ["list", "review", "notebooks", "chapters", "discover", "modelCatalog", "modelSource"]),
  ...actions("novelDrafts", ["status", "entries"], "watch"),
  ...actions("novelDrafts", ["history", "status"], "modelJob"),
])("retries one busy read with the original scope and action %j", async request => {
  vi.useFakeTimers();
  const invoke = vi.fn().mockRejectedValueOnce("visual_assets_busy").mockResolvedValueOnce("read");
  const result = sendPanelRequest(invoke, "editor", request);
  await vi.advanceTimersByTimeAsync(79);
  expect(invoke).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await result).toBe("read");
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenLastCalledWith("visual_assets_control", { workspaceId: "editor", request });
});

it("propagates a second busy read and other errors without another attempt", async () => {
  const [request] = actions("characters", ["recipeVersions"]);
  const busy = Error("visual_assets_busy");
  const invoke = vi.fn().mockRejectedValue(busy);
  await expect(sendPanelRequest(invoke, "editor", request)).rejects.toBe(busy);
  expect(invoke).toHaveBeenCalledTimes(2);
  const failed = vi.fn().mockRejectedValue("visual_assets_library_changed");
  await expect(sendPanelRequest(failed, "editor", request)).rejects.toBe("visual_assets_library_changed");
  expect(failed).toHaveBeenCalledTimes(1);
});
