import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setupVisualAssetsApp } from "./index";
import type { Invoke } from "./AssetLibrary";
import { ReferenceRelink } from "./ReferenceRelink";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value,
}));
afterEach(cleanup);

const ridge = { id: 1, digest: "ridge", referenced: true };
const cove = { id: 2, digest: "cove", referenced: true };
const plan = {
  token: "old", files: ["new.png"], unavailable: 0,
  rows: [{ asset: 1, previous: "ridge.png", matches: [0], conflict: false }],
};
const cancel = {
  workspaceId: "workspace", request: { kind: "relinkReferences", libraryId: "library",
    action: { operation: "cancel", token: "old" } },
};

function start(first: Promise<unknown> = Promise.resolve(plan)) {
  const invoke = vi.fn<Invoke>().mockReturnValueOnce(first).mockResolvedValue({ cancelled: true });
  const onUpdated = vi.fn();
  const show = (assets: typeof ridge[], workspaceId = "workspace", libraryId = "library") =>
    <ReferenceRelink {...{ invoke, workspaceId, libraryId, assets, onUpdated }} disabled={false} />;
  const view = render(show([ridge, cove]));
  fireEvent.click(screen.getByText("Reconnect multiple originals"));
  fireEvent.click(screen.getByText("Choose replacement images"));
  return { ...view, show, invoke, onUpdated };
}

async function select() {
  const original = await screen.findByRole("combobox", { name: /^New original for / });
  fireEvent.change(original, { target: { value: "0" } });
  expect(screen.getByText("Confirm reconnection · 1")).toBeTruthy();
}

it.each([
  ["a target outside the page", { ...plan.rows[0], asset: 9 }],
  ["a repeated target", plan.rows[0]],
  ["a blank original path", { ...plan.rows[0], asset: 2, previous: "  " }],
  ["an ambiguous conflict flag", { ...plan.rows[0], asset: 2, conflict: "false" }],
  ["a missing file", { ...plan.rows[0], asset: 2, matches: [1] }],
  ["a repeated candidate", { ...plan.rows[0], asset: 2, matches: [0, 0] }],
] as const)("rejects the entire preview with %s and releases only that ticket", async (_, row) => {
  const { invoke, onUpdated, unmount } = start(Promise.resolve({ ...plan, rows: [...plan.rows, row] }));
  await screen.findByRole("alert");
  expect(screen.queryByText(/Confirm reconnection/)).toBeNull();
  expect(invoke.mock.calls.map(call => call[1]).slice(1)).toEqual([cancel]);

  invoke.mockResolvedValueOnce({ ...plan, token: "retry" });
  fireEvent.click(screen.getByText("Choose replacement images"));
  await select();
  expect(screen.queryByRole("alert")).toBeNull();
  unmount();
  expect(invoke.mock.calls[3][1].request).toMatchObject({ action: { operation: "cancel", token: "retry" } });
  expect(invoke).toHaveBeenCalledTimes(4);
  expect(onUpdated).not.toHaveBeenCalled();
});

it("does not confirm or cancel an unidentified preview", async () => {
  const { invoke, unmount } = start(Promise.resolve({ ...plan, token: "" }));
  await screen.findByRole("alert");
  expect(screen.queryByText(/Confirm reconnection/)).toBeNull();
  unmount();
  expect(invoke).toHaveBeenCalledOnce();
});

it("does not report a cancelled update as a successful reconnection", async () => {
  const { invoke, onUpdated } = start();
  await select();
  invoke.mockResolvedValueOnce({ updated: 1, cancelled: true });
  fireEvent.click(screen.getByText("Confirm reconnection · 1"));
  await screen.findByText("Choose replacement images");
  expect(onUpdated).not.toHaveBeenCalled();
  expect(invoke).toHaveBeenCalledTimes(2);
});

it.each([true, false])("checks the actual filtered gallery before offering a host preview (isolated %s)", async isolated => {
  const actions: object[] = [];
  let preview = plan;
  const invoke: Invoke = async (_, args) => {
    const request = args.request as { kind: string; query?: string; action: { operation: string } };
    if (request.kind === "list") {
      const assets = [{ ...ridge, name: "Ridge" }, { ...cove, name: "Cove" }];
      return { libraryId: "library", page: {
        assets: assets.filter(asset => asset.name.includes(request.query ?? "")), next: null,
      } };
    }
    if (request.kind === "backupStatus") return { job: null };
    if (request.kind !== "relinkReferences") throw Error("preview_unavailable");
    actions.push(request.action);
    return request.action.operation === "preview" ? preview : { cancelled: true };
  };
  const app = setupVisualAssetsApp({ invoke, isolated, getTarget: () => ({ workspaceId: "workspace" }) });
  const container = document.body.appendChild(document.createElement("div"));
  const open = async () => {
    fireEvent.click(await screen.findByText("Reconnect multiple originals"));
    fireEvent.click(screen.getByText("Choose replacement images"));
  };
  try {
    act(() => app.renderContent(container));
    fireEvent.click(screen.getByRole("button", { name: "Materials and library" }));
    await open();
    await select();
    const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search image filenames" });
    fireEvent.change(search, { target: { value: "Cove" } });
    fireEvent.submit(search.form!);
    await screen.findByText("Cove");
    expect(screen.queryByText(/Confirm reconnection/)).toBeNull();
    preview = { ...plan, token: "stale" };
    await open();
    await screen.findByRole("alert");
    expect(screen.queryByText(/ridge.png/)).toBeNull();
    preview = { ...plan, token: "current", rows: [{ ...plan.rows[0], asset: 2, previous: "cove.png" }] };
    fireEvent.click(screen.getByText("Choose replacement images"));
    await select();
    act(() => app.deactivate());
    expect(actions).toEqual([
      { operation: "preview", assets: [1, 2] }, { operation: "cancel", token: "old" },
      { operation: "preview", assets: [2] }, { operation: "cancel", token: "stale" },
      { operation: "preview", assets: [2] }, { operation: "cancel", token: "current" },
    ]);
  } finally {
    act(() => app.destroy());
    container.remove();
  }
});

it.each<[string, (typeof ridge & { archivedReference?: boolean })[], string?, string?]>([
  ["a different page", [cove]],
  ["no eligible references", []],
  ["replaced content", [{ ...ridge, digest: "new" }, cove]],
  ["an archived reference", [{ ...ridge, archivedReference: true }, cove]],
  ["another workspace", [ridge, cove], "other"],
  ["another library", [ridge, cove], "workspace", "other"],
])("discards unconfirmed changes exactly once for %s", async (_, assets, workspace, library) => {
  const { show, rerender, unmount, invoke, onUpdated } = start();
  await select();
  rerender(show([{ ...ridge }, cove, { ...cove, id: 3, referenced: false }]));
  expect(screen.getByText("Confirm reconnection · 1")).toBeTruthy();
  rerender(show(assets, workspace, library));
  expect(screen.queryByText(/Confirm reconnection/)).toBeNull();
  rerender(show([ridge, cove]));
  expect(screen.queryByText(/Confirm reconnection/)).toBeNull();
  unmount();
  expect(invoke.mock.calls.map(call => call[1]).slice(1)).toEqual([cancel]);
  expect(onUpdated).not.toHaveBeenCalled();
});

it("releases a late preview in its original scope without replacing the new one", async () => {
  let resolve!: (result: unknown) => void;
  const { show, rerender, invoke } = start(new Promise(done => { resolve = done; }));
  rerender(show([cove]));
  invoke.mockResolvedValueOnce({ ...plan, token: "current", rows: [{ ...plan.rows[0], asset: 2, previous: "cove.png" }] });
  fireEvent.click(screen.getByText("Choose replacement images"));
  await select();
  invoke.mockRejectedValueOnce(Error("expired"));
  await act(async () => resolve(plan));
  expect(invoke.mock.calls[2][1]).toEqual(cancel);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("#2 · cove.png")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  await screen.findByText("Choose replacement images");
  expect(invoke.mock.calls[3][1].request).toMatchObject({ action: { operation: "cancel", token: "current" } });
});

it.each(["Cancel", "Confirm reconnection · 1"])("does not cancel again or notify the next page after %s", async action => {
  const { show, rerender, invoke, onUpdated } = start();
  await select();
  let finish!: (result: unknown) => void;
  invoke.mockReturnValueOnce(new Promise(done => { finish = done; }));
  fireEvent.click(screen.getByText(action));
  rerender(show([cove]));
  await act(async () => finish({ updated: 1 }));
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(onUpdated).not.toHaveBeenCalled();
  expect(screen.getByText("Choose replacement images")).toBeTruthy();
});
