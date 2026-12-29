import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";
import { LibraryThumbnail } from "./LibraryThumbnail";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value,
}));

beforeEach(() => {
  // jsdom has no native dialog top layer. Keyboard focus is checked in Chromium.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

const page = [
  { id: 18, name: "same.png", digest: "18" },
  { id: 20, name: "missing.png", digest: "20" },
  { id: 24, name: "same.png", digest: "24" },
];

it.each([true, false])("keeps the viewer open across a late tag save, but never reuses changed pixels (isolated %s)", async isolated => {
  let finish!: () => void;
  let digest = "old";
  let offline = false;
  const previews: number[] = [];
  const invoke: Invoke = async (_, args) => {
    const req = args.request as { kind: string; assetId: number; handle: string };
    if (req.kind === "backupStatus") return { job: null };
    if (req.kind === "list") return { libraryId: "one", page: { next: null,
      assets: [page[0], { ...page[1], referenced: true }, { ...page[2], digest }] } };
    if (req.kind === "preview") {
      previews.push(req.assetId);
      if (req.assetId === 20 && offline) throw Error("reference_volume_offline");
      return { handle: String(req.assetId) + digest };
    }
    if (req.kind === "readPreview") return { mimeType: "image/png", base64: req.handle };
    if (req.kind === "setTags") return new Promise<void>(resolve => { finish = resolve; });
    throw Error("unexpected request");
  };
  render(<AssetLibrary isolated={isolated} workspaceId="local" invoke={invoke} />);
  const open = { name: "Enlarge thumbnail · #24 · same.png" };
  await screen.findByRole("button", open);
  const save = () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Edit tags for same.png" })[0]);
    fireEvent.change(screen.getByLabelText("Tags separated by commas"), { target: { value: "cloud" } });
    fireEvent.click(screen.getByText("Save tags"));
    fireEvent.click(screen.getByRole("button", open));
  };
  save();
  const viewer = screen.getByRole("dialog");
  fireEvent.click(within(viewer).getByText("Actual pixels"));
  offline = true;
  await act(async () => finish());
  expect(viewer.isConnected).toBe(true);
  expect(within(viewer).getByText("Fit to window")).toBeTruthy();
  expect(previews).toEqual([18, 20, 24, 20]);
  expect(screen.getByText("Source drive is offline.")).toBeTruthy();
  fireEvent.click(within(viewer).getByText("Close preview"));
  save();
  digest = "new";
  await act(async () => finish());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(previews).toEqual([18, 20, 24, 20, 20, 24]);
  expect(within(screen.getByRole("button", open)).getByRole("img").getAttribute("src")).toContain("24new");
});

it("steps through available thumbnails by ID without loading originals or changing sheet choices", async () => {
  const invoke = vi.fn<Invoke>(async (_command, args) => {
    const request = args.request as { kind: string; assetId: number; handle: number };
    if (request.kind === "list") {
      return { libraryId: "A", contactSheetAvailable: true, page: { assets: page, next: 24 } };
    }
    if (request.kind === "preview" && request.assetId !== 20) return { handle: request.assetId };
    if (request.kind === "readPreview") return { mimeType: "image/png", base64: String(request.handle) };
    throw Error("unavailable");
  });
  const { rerender } = render(<AssetLibrary invoke={invoke} isolated workspaceId="one" />);
  await screen.findByRole("button", { name: "Enlarge thumbnail · #24 · same.png" });
  expect(screen.queryByRole("button", { name: /Enlarge thumbnail · #20/ })).toBeNull();
  fireEvent.click(screen.getByText("Create contact sheet"));
  const choice = screen.getAllByRole<HTMLInputElement>("checkbox", { name: /Add to contact sheet/ })[0];
  fireEvent.click(choice);
  invoke.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Enlarge thumbnail · #18 · same.png" }));
  const dialog = screen.getByRole("dialog", { name: "Thumbnail viewer" });
  const inside = within(dialog);
  expect(inside.getByText("1 / 2")).toBeTruthy();
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(inside.getByText("#24")).toBeTruthy();
  expect(inside.getByRole("img").getAttribute("src")).toBe("data:image/png;base64,24");
  fireEvent.click(inside.getByText("Next thumbnail"));
  expect(inside.getByText("#18")).toBeTruthy();
  fireEvent.click(inside.getByText("Previous thumbnail"));
  expect(inside.getByText("#24")).toBeTruthy();
  fireEvent.click(inside.getByText("Actual pixels"));
  expect(inside.getByText("Fit to window")).toBeTruthy();
  fireEvent.keyDown(inside.getByRole("img").parentElement!, { key: "ArrowLeft" });
  expect(inside.getByText("#24")).toBeTruthy();
  fireEvent.click(inside.getByText("Close preview"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(choice.checked).toBe(true);
  expect(invoke).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Enlarge thumbnail · #24 · same.png" }));
  rerender(<AssetLibrary invoke={invoke} isolated workspaceId="two" />);
  await screen.findByRole("button", { name: "Enlarge thumbnail · #24 · same.png" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("retains the selected ID while more previews arrive and dismisses on native cancel", () => {
  const props = { asset: page[2], page, onError: vi.fn() };
  const { rerender } = render(<LibraryThumbnail {...props} previews={{ 24: { url: "last" } }} />);
  fireEvent.click(screen.getByRole("button"));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText<HTMLButtonElement>("Next thumbnail").disabled).toBe(true);
  rerender(<LibraryThumbnail {...props} previews={{ 18: { url: "first" }, 24: { url: "last" } }} />);
  expect(within(dialog).getByText("2 / 2")).toBeTruthy();
  expect(within(dialog).getByRole("img").getAttribute("src")).toBe("last");
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(screen.getByRole("button"));
  fireEvent.click(screen.getByText("Previous thumbnail"));
  expect(screen.getByText("#18")).toBeTruthy();
  rerender(<LibraryThumbnail {...props} previews={{ 24: { url: "last" } }} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});
