import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (s: string) => s }));
afterEach(cleanup);

const original = "  远山，暮色, 晚霞  ";
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Tags separated by commas" });
const edit = (name: string) => fireEvent.click(button("Edit tags for " + name));

async function gallery(isolated = true) {
  const ridge = { id: 1, name: "Ridge", digest: "same", tags: ["old"] };
  const cove = { id: 2, name: "Cove", digest: "same", tags: [] as string[] };
  const data = { libraryId: "first", ridge, cove };
  const save = vi.fn(async (id: number, _previous: string[], tags: string[]) => {
    (id === 1 ? ridge : cove).tags = [...tags];
  });
  const reads: string[] = [];
  const invoke: Invoke = async (_cmd, args) => {
    const r = args.request as { kind: string; assetId: number; previous: string[]; tags: string[]; query?: string };
    if (r.kind === "setTags") return save(r.assetId, r.previous, r.tags);
    if (r.kind === "backupStatus") return { job: null };
    if (r.kind !== "list") throw Error("no_preview");
    reads.push(String(args.workspaceId));
    // A real SQLite request crosses an event-loop boundary.
    await new Promise(resolve => setTimeout(resolve, 0));
    const assets = [ridge, cove].filter(a => a.name.includes(r.query ?? ""));
    return structuredClone({ libraryId: data.libraryId, page: { assets, next: null } });
  };
  const app = (workspaceId: string) => <AssetLibrary isolated={isolated} workspaceId={workspaceId} invoke={invoke} />;
  const view = render(app("workspace"));
  await screen.findByText("Ridge");
  edit("Ridge");
  fireEvent.change(field(), { target: { value: original } });
  const query = screen.getByRole("searchbox", { name: "Search image filenames" });
  async function filter(value: string) {
    query.focus();
    fireEvent.change(query, { target: { value } });
    fireEvent.click(button("Search"));
    await screen.findByText("Cove");
  }
  return { data, save, reads, query, filter, switchWorkspace: () => view.rerender(app("other")) };
}

it.each([true, false])("keeps editing another image during a tag readback (isolated %s)", async isolated => {
  const { data, save, reads } = await gallery(isolated);
  let finish!: () => void;
  save.mockImplementationOnce(async () => {
    await new Promise<void>(resolve => { finish = resolve; });
    data.cove.tags = ["coast"];
  });
  edit("Cove");
  const second = within(screen.getByText("Cove").closest("figure")!);
  fireEvent.change(second.getByRole("textbox"), { target: { value: "coast" } });
  fireEvent.click(second.getByRole("button", { name: "Save tags" }));
  const first = within(screen.getByText("Ridge").closest("figure")!);
  const editor = first.getByRole<HTMLTextAreaElement>("textbox");
  editor.focus();
  editor.setSelectionRange(2, 4, "backward");
  fireEvent.compositionStart(editor);
  await act(async () => finish());
  await screen.findByRole("button", { name: "coast" });
  expect(reads).toEqual(["workspace", "workspace"]);
  expect(document.activeElement === editor).toBe(true);
  expect([editor.selectionStart, editor.selectionEnd, editor.selectionDirection]).toEqual([2, 4, "backward"]);
  expect(screen.getByText("Finish typing to review tag changes.")).toBeTruthy();
  fireEvent.keyDown(editor, { key: "Enter", isComposing: true });
  fireEvent.compositionEnd(editor);
  expect(field().value).toBe(original);
  expect(save).toHaveBeenCalledExactlyOnceWith(2, [], ["coast"]);
});

it("does not refresh a new workspace when an old save finishes", async () => {
  const { save, reads, switchWorkspace } = await gallery();
  let finish!: () => void;
  save.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(button("Save tags"));
  switchWorkspace();
  await screen.findByRole("button", { name: "Edit tags for Ridge" });
  edit("Ridge");
  fireEvent.change(field(), { target: { value: "new draft" } });
  await act(async () => finish());
  expect(reads).toEqual(["workspace", "other"]);
  expect(field().value).toBe("new draft");
  expect(document.activeElement === field()).toBe(true);
});

it("keeps the other image's exact draft after a delayed refresh without taking focus", async () => {
  const { save } = await gallery();
  edit("Cove");
  const second = within(screen.getByText("Cove").closest("figure")!);
  fireEvent.change(second.getByRole("textbox"), { target: { value: "coast" } });
  const submit = second.getByRole("button", { name: "Save tags" });
  submit.focus();
  fireEvent.click(submit);
  await screen.findByRole("button", { name: "coast" });
  expect(field().value).toBe(original);
  expect(document.activeElement).toBe(button("Edit tags for Cove"));
  expect(save).toHaveBeenCalledExactlyOnceWith(2, [], ["coast"]);
  fireEvent.click(button("Cancel"));
  edit("Ridge");
  expect(field().value).toBe("old");
});

it("retains the original conflict check when a filtered image comes back with new tags", async () => {
  const { data, save, query, filter } = await gallery();
  await filter("Cove");
  expect(screen.queryByText("Ridge")).toBeNull();
  data.ridge.tags = ["remote"];
  await filter("");
  expect(document.activeElement).toBe(query);
  expect(field().value).toBe(original);
  save.mockRejectedValueOnce(Error("visual_assets_tags_changed"));
  fireEvent.click(button("Save tags"));
  await screen.findByRole("alert");
  expect(save).toHaveBeenCalledExactlyOnceWith(1, ["old"], ["远山", "暮色", "晚霞"]);
  expect(field().value).toBe(original);
  fireEvent.click(button("Cancel"));
  edit("Ridge");
  expect(field().value).toBe("remote");
});

it.each(["success", "failure"])("preserves the in-flight save across filtering until %s", async (outcome) => {
  const { filter, save, data } = await gallery();
  let finish!: () => void;
  save.mockImplementationOnce(async () => {
    await new Promise<void>(resolve => { finish = resolve; });
    if (outcome === "failure") throw Error("busy");
    data.ridge.tags = ["远山"];
  });
  fireEvent.click(button("Save tags"));
  await filter("Cove");
  await filter("");
  expect(field().disabled).toBe(true);
  expect(button("Cancel").disabled).toBe(true);
  fireEvent.submit(field().form!);
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  if (outcome === "success") {
    await screen.findByRole("button", { name: "远山" });
    expect(screen.queryByRole("textbox")).toBeNull();
  } else {
    await screen.findByRole("alert");
    expect(field().value).toBe(original);
    expect(button("Save tags").disabled).toBe(false);
  }
});

it.each(["digest", "library", "workspace"])("does not reuse drafts after a %s change", async (scope) => {
  const { data, filter, switchWorkspace, save } = await gallery();
  await filter("Cove");
  if (scope === "digest") data.ridge.digest = "replacement";
  if (scope === "library") data.libraryId = "other";
  if (scope === "workspace") {
    switchWorkspace();
    await waitFor(() => expect(button("Search").disabled).toBe(false));
  }
  await filter("");
  expect(screen.queryByRole("textbox")).toBeNull();
  edit("Ridge");
  expect(field().value).toBe("old");
  expect(save).not.toHaveBeenCalled();
});
