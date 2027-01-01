import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";
import { ContactSheet, SheetChoice } from "./ContactSheet";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (key: string) => key }));
afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
async function library() {
  const submit = vi.fn<(request: unknown) => Promise<unknown>>();
  const invoke: Invoke = async (_, {request}) => {
    const { kind, after } = request as { kind: string; after: number };
    if (kind === "contactSheet") return submit(request);
    if (kind === "backupStatus") return { job: null };
    if (kind === "list") return {
      libraryId: "qa", contactSheetAvailable: true,
      page: { next: after ? null : 1, assets: [{ id: after ? 2 : 1, name: after ? "wide.png" : "tall.png", digest: "digest" }] },
    };
    throw Error("thumbnail unavailable");
  };
  const view = render(<AssetLibrary workspaceId="A" invoke={invoke} />);
  await screen.findByText("tall.png");
  click("Create contact sheet");
  click("Next");
  fireEvent.click(await screen.findByLabelText("Add to contact sheet · wide.png"));
  click("Previous");
  fireEvent.click(await screen.findByLabelText("Add to contact sheet · tall.png"));
  return { submit, view, invoke };
}

it("preserves cross-page order, previews before save and keeps the preview after cancellation or collision",async () => {
  const { submit } = await library();
  expect(submit).not.toHaveBeenCalled();
  submit.mockResolvedValueOnce({digest:"sha",base64:"YWJj"}).mockResolvedValueOnce({cancelled:true})
    .mockRejectedValueOnce("contact_sheet_exists").mockResolvedValueOnce({saved:true});
  click("Preview contact sheet");
  expect((await screen.findByAltText("Contact sheet preview")).getAttribute("src")).toBe("data:image/png;base64,YWJj");
  fireEvent.load(screen.getByAltText("Contact sheet preview"));
  const request={kind:"contactSheet",libraryId:"qa",ids:[2,1]};
  expect(submit).toHaveBeenCalledWith(request);
  for(const notice of ["Save cancelled.","File already exists. Choose another PNG name.","Contact sheet saved."]) {
    click("Save PNG as…");
    await screen.findByText(notice);
    expect(submit).toHaveBeenLastCalledWith({...request,confirmedDigest:"sha"});
  }
  fireEvent.click(screen.getByTitle("Remove from sheet · wide.png"));
  expect(screen.queryByAltText("Contact sheet preview")).toBeNull();
  expect(screen.queryByText("Save PNG as…")).toBeNull();
});

it("requires a visible preview and never reports a cancelled save as successful", async () => {
  const { submit } = await library();
  submit.mockResolvedValueOnce({ digest: "broken", base64: "YWJj" })
    .mockResolvedValueOnce({ digest: "retry", base64: "ZGVm" })
    .mockResolvedValueOnce({ saved: true, cancelled: true });
  click("Preview contact sheet");
  const broken = await screen.findByAltText("Contact sheet preview");
  click("Save PNG as…");
  expect(submit).toHaveBeenCalledOnce();
  fireEvent.error(broken);
  expect(screen.queryByText("Save PNG as…")).toBeNull();
  expect(screen.getByText("Could not prepare or save the contact sheet. Try again.")).toBeTruthy();
  click("Preview contact sheet");
  fireEvent.load(await screen.findByAltText("Contact sheet preview"));
  click("Save PNG as…");
  await screen.findByText("Save cancelled.");
  expect(screen.queryByText("Contact sheet saved.")).toBeNull();
  expect(submit).toHaveBeenLastCalledWith({ kind: "contactSheet", libraryId: "qa", ids: [2, 1], confirmedDigest: "retry" });
});

it("identifies missing originals, invalidates stale previews and clears selections across workspaces",async () => {
  const { submit, view, invoke } = await library();
  submit.mockRejectedValueOnce("contact_sheet_missing_2").mockResolvedValueOnce({base64:"YWJj",digest:"sha"}).mockRejectedValueOnce("contact_sheet_changed");
  click("Preview contact sheet");
  await screen.findByText(/Image 2 is unavailable/);
  expect(screen.queryByText("Save PNG as…")).toBeNull();
  click("Preview contact sheet");
  fireEvent.load(await screen.findByAltText("Contact sheet preview"));
  click("Save PNG as…");
  await screen.findByText("Images changed. Preview the contact sheet again.");
  expect(screen.queryByAltText("Contact sheet preview")).toBeNull();
  view.rerender(<AssetLibrary workspaceId="B" invoke={invoke} />);
  await screen.findByText("Create contact sheet");
  expect(screen.queryByTitle("Remove from sheet · wide.png")).toBeNull();
});

it("moves across pages by keyboard and pointer, then saves only the new preview order", async () => {
  const { submit } = await library();
  submit.mockResolvedValueOnce({ digest: "old", base64: "YWJj" })
    .mockResolvedValueOnce({ digest: "new", base64: "ZGVm" })
    .mockResolvedValueOnce({ cancelled: true });
  click("Preview contact sheet");
  await screen.findByAltText("Contact sheet preview");
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  expect(button("Move earlier in sheet · 1 / 2 · wide.png").disabled).toBe(true);
  expect(button("Move later in sheet · 2 / 2 · tall.png").disabled).toBe(true);
  const move = button("Move earlier in sheet · 2 / 2 · tall.png");
  move.focus();
  fireEvent.keyDown(move, { altKey: true, key: "ArrowDown" });
  expect(screen.getByAltText("Contact sheet preview")).toBeTruthy();
  fireEvent.keyDown(move, { altKey: true, key: "ArrowUp" });
  expect(screen.queryByAltText("Contact sheet preview")).toBeNull();
  expect(screen.queryByText("Save PNG as…")).toBeNull();
  expect(document.activeElement).toBe(button("Move later in sheet · 1 / 2 · tall.png"));
  expect(screen.getByText("Contact sheet · 1")).toBeTruthy();
  click("Move later in sheet · 1 / 2 · tall.png");
  click("Move earlier in sheet · 2 / 2 · tall.png");
  expect(submit).toHaveBeenCalledTimes(1);
  click("Preview contact sheet");
  fireEvent.load(await screen.findByAltText("Contact sheet preview"));
  expect(submit).toHaveBeenLastCalledWith({ kind: "contactSheet", libraryId: "qa", ids: [1, 2] });
  click("Save PNG as…");
  await screen.findByText("Save cancelled.");
  expect(submit).toHaveBeenLastCalledWith({ kind: "contactSheet", libraryId: "qa", ids: [1, 2], confirmedDigest: "new" });
  expect(screen.getByAltText("Contact sheet preview")).toBeTruthy();
  click("Exit selection");
  expect(screen.queryByRole("list", { name: "Contact sheet order" })).toBeNull();
});

it("keeps 16 slots, renumbers after removal and locks ordering during preview", async () => {
  const invoke = vi.fn<Invoke>().mockResolvedValue({ digest: "sixteen", base64: "YWJj" });
  const assets = Array.from({ length: 17 }, (_, i) => ({ id: i + 1, name: "sample.png" }));
  render(<ContactSheet libraryId="qa" workspaceId="A" invoke={invoke} disabled={false}>
    {assets.map(asset => <SheetChoice key={asset.id} asset={asset} />)}
  </ContactSheet>);
  click("Create contact sheet");
  const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
  for (const box of boxes.slice(0, 16)) fireEvent.click(box);
  expect(boxes[16].disabled).toBe(true);
  click("Move earlier in sheet · 2 / 16 · sample.png");
  click("Remove from sheet · 3 / 16 · sample.png");
  expect(boxes[2].checked).toBe(false);
  expect(boxes[16].disabled).toBe(false);
  fireEvent.click(boxes[16]);
  click("Preview contact sheet");
  expect((screen.getByRole("button", { name: "Move later in sheet · 1 / 16 · sample.png" }) as HTMLButtonElement).disabled).toBe(true);
  await screen.findByAltText("Contact sheet preview");
  expect(invoke).toHaveBeenCalledWith("visual_assets_control", { workspaceId: "A", request: {
    kind: "contactSheet", libraryId: "qa", ids: [2, 1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  } });
  click("Clear selection");
  expect(screen.queryByAltText("Contact sheet preview")).toBeNull();
  expect(boxes.every(box => !box.checked && !box.disabled)).toBe(true);
});
