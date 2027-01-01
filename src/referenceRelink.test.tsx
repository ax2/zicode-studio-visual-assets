import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReferenceRelink } from "./ReferenceRelink";
import type { Invoke } from "./AssetLibrary";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value }));
afterEach(cleanup);

async function preview(stale = false) {
  const onUpdated = vi.fn();
  const invoke = vi.fn<Invoke>(async (_, args) => {
    const { action } = args.request as { action: { operation: string } };
    if (action.operation === "preview") return {
      token: "ticket", files: ["another.png", "copy.png"], unavailable: 1,
      rows: [{ asset: 1, previous: "old.png", matches: [0, 1] },
        { asset: 2, previous: "conflict.png", matches: [], conflict: true },
        { asset: 3, previous: "gone.png", matches: [] }],
    };
    if (stale) throw Error("reference_identity_changed");
    return { updated: 1 };
  });
  const assets = [1, 2, 3, 4, 5].map(id => ({ id, referenced: id !== 4, archivedReference: id === 5 }));
  render(<ReferenceRelink invoke={invoke} workspaceId="scope" libraryId="library" assets={assets} disabled={false} onUpdated={onUpdated} />);
  fireEvent.click(screen.getByText("Reconnect multiple originals"));
  fireEvent.click(screen.getByText("Choose replacement images"));
  await screen.findByText("Multiple matches");
  expect(invoke.mock.calls[0][1]).toEqual({ workspaceId: "scope", request: { libraryId: "library",
    kind: "relinkReferences", action: { operation: "preview", assets: [1, 2, 3] } } });
  expect(screen.getByText("No matching original")).toBeTruthy();
  expect(screen.getByText("Same name, different content")).toBeTruthy();
  expect((screen.getByText("Confirm reconnection · 0") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
  expect(screen.getByText("→ another.png")).toBeTruthy();
  return { invoke, onUpdated };
}

it("submits only explicit choices including file zero, without a renderer path", async () => {
  const { invoke, onUpdated } = await preview();
  fireEvent.click(screen.getByText("Confirm reconnection · 1"));
  await screen.findByText("Choose replacement images");
  expect(invoke.mock.calls[1][1].request).toEqual({ libraryId: "library", kind: "relinkReferences",
    action: { operation: "apply", token: "ticket", choices: [{ asset: 1, file: 0 }] } });
  expect(onUpdated).toHaveBeenCalledOnce();
});

const filter = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("discards even hidden choices without changing any reference", async () => {
  const { invoke, onUpdated } = await preview();
  expect(screen.getByRole("group", { name: "Filter references" }).tagName).toBe("FIELDSET");
  filter("No matching original · 1");
  expect(screen.getByText("Hidden references included in this update · 1")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  await screen.findByText("Choose replacement images");
  expect(invoke.mock.calls[1][1].request).toMatchObject({ action: { operation: "cancel", token: "ticket" } });
  expect(onUpdated).not.toHaveBeenCalled();
});

it("requires a new preview after a stale grant", async () => {
  const { onUpdated } = await preview(true);
  filter("Selected references · 1");
  fireEvent.click(screen.getByText("Confirm reconnection · 1"));
  await screen.findByRole("alert");
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(onUpdated).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Choose replacement images"));
  expect((await screen.findByRole("button", { name: "All references · 3" })).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("");
  expect((screen.getByText("Confirm reconnection · 0") as HTMLButtonElement).disabled).toBe(true);
});

it("retains hidden choices, reviews replacements and applies the full selection by candidate index", async () => {
  const onUpdated = vi.fn();
  const rows = [
    { asset: 1, previous: "old/tree.png", matches: [0] },
    { asset: 2, previous: "old/river.png", matches: [1, 2] },
    { asset: 3, previous: "old/sky.png", matches: [], conflict: true },
    { asset: 4, previous: "old/gone.png", matches: [] },
  ];
  const invoke = vi.fn<Invoke>()
    .mockResolvedValueOnce({
      token: "preview", files: ["new/tree.png", "first/river.png", "second/river.png"], rows, unavailable: 0,
    })
    .mockResolvedValueOnce({ updated: 2 });
  const assets = rows.map(row => ({ id: row.asset, referenced: true }));
  render(<ReferenceRelink invoke={invoke} workspaceId="scope" libraryId="library" assets={assets}
    disabled={false} onUpdated={onUpdated} />);
  fireEvent.click(screen.getByText("Reconnect multiple originals"));
  fireEvent.click(screen.getByText("Choose replacement images"));
  await screen.findByText("All references · 4");

  const river = () => screen.getByLabelText("New original for #2 old/river.png") as HTMLSelectElement;
  const tree = () => screen.getByLabelText("New original for #1 old/tree.png") as HTMLSelectElement;
  fireEvent.change(tree(), { target: { value: "0" } });
  filter("Multiple matches · 1");
  expect(screen.getAllByRole("combobox")).toHaveLength(1);
  fireEvent.change(river(), { target: { value: "1" } });
  expect(screen.getByText("Changes · 1 visible / 2 total")).toBeTruthy();
  filter("Selected references · 2");
  expect(screen.queryByText(/Hidden references/)).toBeNull();
  fireEvent.change(river(), { target: { value: "2" } });
  expect(screen.getByText("→ second/river.png")).toBeTruthy();
  fireEvent.change(tree(), { target: { value: "" } });
  expect(document.activeElement).toBe(screen.getByText("Selected references · 1"));
  fireEvent.change(river(), { target: { value: "" } });
  expect(screen.getByText("No references match this filter.")).toBeTruthy();
  expect((screen.getByText("Confirm reconnection · 0") as HTMLButtonElement).disabled).toBe(true);

  filter("All references · 4");
  expect(tree().value).toBe("");
  expect(river().value).toBe("");
  fireEvent.change(tree(), { target: { value: "0" } });
  fireEvent.change(river(), { target: { value: "2" } });
  filter("No matching original · 1");
  expect(screen.getByText("#4 · old/gone.png")).toBeTruthy();
  expect(screen.queryByText("#3 · old/sky.png")).toBeNull();
  filter("Same name, different content · 1");
  expect(screen.getByText("#3 · old/sky.png")).toBeTruthy();
  expect(screen.queryByText("#4 · old/gone.png")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByText("Changes · 0 visible / 2 total")).toBeTruthy();
  expect(screen.getByText("Hidden references included in this update · 2")).toBeTruthy();
  expect(invoke).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("Confirm reconnection · 2"));
  await screen.findByText("Choose replacement images");
  expect(invoke.mock.calls[1][1]).toEqual({ workspaceId: "scope", request: {
    libraryId: "library", kind: "relinkReferences", action: {
      operation: "apply", token: "preview", choices: [{ asset: 1, file: 0 }, { asset: 2, file: 2 }],
    },
  } });
  expect(onUpdated).toHaveBeenCalledWith(2);
});
