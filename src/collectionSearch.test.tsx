import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";
import { AssetCollectionPicker, CollectionToolbar } from "./Collections";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value }));
afterEach(cleanup);

const prefix = "旅行素材-" + "Summer".repeat(8);
const collections = Array.from({ length: 32 }, (_, n) => ({ id: "id-" + n, name: prefix + "-" + n }));
const target = collections[31];
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const search = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search collection names" });
const gallery = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Filter by collection" });
const item = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Choose a collection for 岛.png" });
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

it.each([true, false])("keeps membership filters and a sibling tag draft after removal (isolated %s)", async isolated => {
  let member = true;
  const writes: unknown[] = [];
  const invoke: Invoke = async (_, args) => {
    const req = args.request as { kind: string; edit?: unknown };
    if (req.kind === "backupStatus") return { job: null };
    if (req.kind === "changeCollections") {
      writes.push(req.edit);
      member = false;
      return {};
    }
    if (req.kind === "list") return { libraryId: "one", collections, page: { next: null, assets: [
      { id: 7, name: "岛.png", digest: "7", collectionIds: member ? [target.id] : [] },
      { id: 8, name: "海.png", digest: "8" },
    ] } };
    throw Error("no_preview");
  };
  render(<AssetLibrary isolated={isolated} workspaceId="local" invoke={invoke} />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit tags for 海.png" }));
  const draft = screen.getByRole("textbox", { name: "Tags separated by commas" });
  change(draft, "晚霞，海岸");
  fireEvent.click(button("Find collections for 岛.png"));
  const field = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search collections for 岛.png" });
  change(field, "Summer-31");
  fireEvent.click(screen.getByLabelText("Only collections containing this image"));
  fireEvent.click(button("Remove from collection"));
  await screen.findByText("No matching collections.");
  expect(writes).toEqual([{ kind: "membership", assetId: 7, id: target.id, member: false }]);
  expect(field.isConnected && draft.isConnected).toBe(true);
  expect(field.value).toBe("Summer-31");
  expect(item().disabled).toBe(true);
  fireEvent.keyDown(field, { key: "Escape" });
  expect(item().value).toBe(target.id);
  expect(within(item()).getByRole("option", { name: target.name })).toBeTruthy();
});

it.each(["workspace", "library"])("drops the old collection form and ignores late writes on %s change", async scope => {
  let libraryId = "one";
  let finish!: () => void;
  const read = vi.fn(() => ({ libraryId, collections, page: { assets: [], next: null } }));
  const invoke: Invoke = async (_, args) => {
    if ((args.request as { kind: string }).kind === "list") return read();
    return new Promise<void>(resolve => { finish = resolve; });
  };
  const app = (id: string) => <AssetLibrary isolated workspaceId={id} invoke={invoke} />;
  const view = render(app("first"));
  await screen.findByText("Import an image to start your visual library.");
  fireEvent.click(screen.getByText("Collections", { selector: "summary" }));
  change(search(), "Summer-31");
  fireEvent.click(button("New collection"));
  change(screen.getByLabelText("Collection name"), "private draft");
  fireEvent.click(button("Save collection"));
  if (scope === "workspace") view.rerender(app("second"));
  else { libraryId = "two"; fireEvent.click(button("Refresh")); }
  await screen.findByText("Import an image to start your visual library.");
  expect(screen.queryByLabelText("Collection name")).toBeNull();
  expect(search().value).toBe("");
  await act(async () => finish());
  expect(read).toHaveBeenCalledTimes(2);
});

it("narrows existing names locally without selecting a result, reloading the gallery or writing", async () => {
  const invoke = vi.fn<Invoke>(async (_, args) => {
    if ((args.request as { kind: string }).kind === "list") return {
      libraryId: "library", collections,
      page: { next: null, assets: [{ id: 7, name: "岛.png", digest: "test", collectionIds: [target.id] }] },
    };
    throw Error("preview unavailable");
  });
  render(<AssetLibrary isolated workspaceId="local" invoke={invoke} />);
  await screen.findByText("Preview unavailable");
  fireEvent.click(screen.getByText("Collections", { selector: "summary" }));
  expect(screen.queryByRole("searchbox", { name: "Search collections for 岛.png" })).toBeNull();
  invoke.mockClear();

  change(search(), "  sUmMeR-3  ");
  fireEvent.keyDown(search(), { key: "Enter" });
  expect(Array.from(gallery().options, option => option.value)).toEqual(["", "id-3", "id-30", "id-31"]);
  expect(gallery().value).toBe("");
  expect(screen.getByText("Matching collections · 3 / 32")).toBeTruthy();
  fireEvent.click(button("Find collections for 岛.png"));
  const field = screen.getByRole("searchbox", { name: "Search collections for 岛.png" });
  expect(document.activeElement).toBe(field);
  fireEvent.click(screen.getByLabelText("Only collections containing this image"));
  expect(item().options).toHaveLength(2);
  expect(item().value).toBe(target.id);
  expect(gallery().options).toHaveLength(4);
  change(field, "missing");
  expect(item().disabled).toBe(true);
  expect(button("Remove from collection").disabled).toBe(true);
  fireEvent.click(button("Find collections for 岛.png"));
  expect(item().options).toHaveLength(33);
  expect(invoke).not.toHaveBeenCalled();

  change(gallery(), target.id);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("visual_assets_control", {
    workspaceId: "local", request: { kind: "list", after: 0, collectionId: target.id },
  }));
});

it("preserves the gallery filter and blocks a hidden deletion even on form submit", () => {
  const onEdit = vi.fn();
  const onSelect = vi.fn();
  render(<CollectionToolbar collections={collections} selected={target.id} disabled={false}
    onEdit={onEdit} onSelect={onSelect} />);
  expect(screen.getByText(target.name, { selector: "bdi" })).toBeTruthy();
  fireEvent.click(button("Delete collection"));
  change(search(), "summer-2");
  expect(gallery().value).toBe(target.id);
  expect(gallery().selectedOptions[0].disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Rename collection" })).toBeNull();
  expect(button("Confirm collection deletion").disabled).toBe(true);
  fireEvent.submit(button("Confirm collection deletion").form!);
  change(search(), "no match");
  expect(screen.getByText("No matching collections.")).toBeTruthy();
  expect(gallery().disabled).toBe(true);
  fireEvent.compositionStart(search());
  fireEvent.keyDown(search(), { key: "Escape" });
  expect(search().value).toBe("no match");
  fireEvent.compositionEnd(search());
  fireEvent.keyDown(search(), { key: "Escape" });
  expect(search().value).toBe("");
  expect(gallery().value).toBe(target.id);
  expect(button("Confirm collection deletion").disabled).toBe(false);
  fireEvent.keyDown(search(), { key: "ArrowDown" });
  expect(document.activeElement).toBe(gallery());
  expect(onSelect).not.toHaveBeenCalled();
  expect(onEdit).not.toHaveBeenCalled();
});

it("keeps a rename draft but rejects changed or disabled targets", () => {
  const props = { collections, selected: target.id, onEdit: vi.fn(), onSelect: vi.fn() };
  const view = render(<CollectionToolbar {...props} disabled={false} />);
  fireEvent.click(button("Rename collection"));
  const draft = screen.getByLabelText<HTMLInputElement>("Collection name");
  change(draft, "Edited");
  change(search(), "Summer-9");
  expect(button("Save collection").disabled).toBe(true);
  fireEvent.click(button("Clear collection filters"));
  expect(document.activeElement).toBe(search());
  expect(draft.value).toBe("Edited");
  view.rerender(<CollectionToolbar {...props} disabled />);
  expect(search().disabled).toBe(true);
  expect(button("Save collection").disabled).toBe(true);
  view.rerender(<CollectionToolbar {...props} disabled={false} collections={[{ ...target, name: "Changed" }]} />);
  fireEvent.submit(button("Save collection").form!);
  expect(props.onEdit).not.toHaveBeenCalled();
});

it("filters memberships by current ID, prevents hidden and duplicate writes and follows membership changes", async () => {
  let finish!: () => void;
  const onEdit = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const props = { collections, selected: "", memberships: ["id-1", "id-3"], assetId: 7, name: "岛.png", onEdit };
  const view = render(<AssetCollectionPicker {...props} disabled={false} />);
  fireEvent.click(button("Find collections for 岛.png"));
  const field = screen.getByRole<HTMLInputElement>("searchbox");
  const only = screen.getByRole<HTMLInputElement>("checkbox");
  change(field, "summer-31");
  expect(item().value).toBe("");
  expect(button("Remove from collection").disabled).toBe(true);
  expect(within(item()).getByRole("option", { name: target.name })).toBeTruthy();
  change(item(), target.id);
  fireEvent.click(only);
  expect(item().disabled).toBe(true);
  expect(button("Add to collection").disabled).toBe(true);
  fireEvent.keyDown(field, { key: "Escape" });
  expect(item().value).toBe(target.id);
  expect(only.checked).toBe(false);
  expect(onEdit).not.toHaveBeenCalled();
  fireEvent.click(button("Add to collection"));
  expect(field.disabled && only.disabled && item().disabled).toBe(true);
  fireEvent.click(button("Add to collection"));
  expect(onEdit).toHaveBeenCalledOnce();
  expect(onEdit).toHaveBeenCalledWith({ kind: "membership", assetId: 7, id: target.id, member: true });
  finish();
  await waitFor(() => expect(field.disabled).toBe(false));
  view.rerender(<AssetCollectionPicker {...props} disabled={false} memberships={["id-1", target.id]} />);
  fireEvent.click(only);
  expect(button("Remove from collection").disabled).toBe(false);
  view.rerender(<AssetCollectionPicker {...props} disabled={false} memberships={["id-1"]} />);
  expect(item().value).toBe("");
  expect(button("Add to collection").disabled).toBe(true);
  fireEvent.click(button("Clear collection filters"));
  expect(item().value).toBe(target.id);
  expect(button("Add to collection").disabled).toBe(false);
  expect(onEdit).toHaveBeenCalledOnce();
});
