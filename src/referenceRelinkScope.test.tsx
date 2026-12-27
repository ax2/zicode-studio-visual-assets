import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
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
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "0" } });
  expect(screen.getByText("Confirm reconnection · 1")).toBeTruthy();
}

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
