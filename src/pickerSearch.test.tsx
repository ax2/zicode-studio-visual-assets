import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { libraryRequest, OutfitImagePicker, type LibraryRequest } from "./OutfitImagePicker";
import type { Invoke } from "./VisualAssetsApp";

vi.mock("@zicode/studio-sdk", async load => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (text: string) => text,
}));
afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = () => screen.getByRole<HTMLInputElement>("searchbox");
const edit = (value: string) => fireEvent.change(search(), { target: { value } });
function browse(request: LibraryRequest) {
  const select = vi.fn();
  const pending = vi.fn();
  render(<OutfitImagePicker title="Person image" request={request} libraryId="test"
    disabled={false} onSelect={select} onBusyChange={pending} />);
  click("Choose from library · Person image");
  return { select, pending };
}
const first = { libraryId: "test", page: { assets: [{ id: 3, name: "云.png" }], next: 30 } };
const second = { libraryId: "test", page: { assets: [{ id: 42, name: "远景.png" }], next: 61 } };

it("keeps cursors with committed searches, resets new terms and ignores IME candidate keys", async () => {
  const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    .mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    .mockResolvedValueOnce({ libraryId: "test", page: { assets: [], next: null } })
    .mockResolvedValueOnce(first);
  const { select } = browse(request);
  await screen.findByText("云.png");
  click("Next page");
  await screen.findByText("远景.png");
  click("Previous");
  await screen.findByText("云.png");
  click("Next page");
  await screen.findByText("Image selection page 2");
  edit("雾");
  expect(screen.queryByText("远景.png")).toBeNull();
  expect(screen.queryByText("Next page")).toBeNull();
  fireEvent.compositionStart(search());
  fireEvent.keyDown(search(), { key: "Enter" });
  fireEvent.keyDown(search(), { key: "Escape" });
  fireEvent.compositionEnd(search());
  expect(request).toHaveBeenCalledTimes(4);
  fireEvent.keyDown(search(), { key: "Enter" });
  await screen.findByText("No filenames match this search.");
  click("Clear search");
  await screen.findByText("云.png");
  expect(search().value).toBe("");
  expect(request.mock.calls.map(([r]) => [r.kind, r.query, r.after])).toEqual([
    ["list", undefined, 0], ["list", undefined, 30], ["list", undefined, 0],
    ["list", undefined, 30], ["list", "雾", 0], ["list", undefined, 0],
  ]);
  click("云.png");
  expect(select).toHaveBeenCalledWith(first.page.assets[0]);
});

it("retries the failed page exactly, refuses a different library, and returns focus on cancel", async () => {
  const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ ...second, libraryId: "another" }).mockResolvedValueOnce(second);
  const { select, pending } = browse(request);
  await screen.findByText("云.png");
  click("Next page");
  await screen.findByRole("alert");
  expect(screen.queryByText("远景.png")).toBeNull();
  screen.getByRole("button", { name: "Try again" }).focus();
  click("Try again");
  await screen.findByText("远景.png");
  expect(document.activeElement).toBe(search());
  expect(request.mock.calls[2]).toEqual(request.mock.calls[1]);
  fireEvent.keyDown(search(), { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByText("Choose from library · Person image"));
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(select).not.toHaveBeenCalled();
  expect(pending).toHaveBeenLastCalledWith(false);
});

it("focuses the search on each new page and lets Escape close it from a result", async () => {
  const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const { select } = browse(request);
  const next = await screen.findByRole("button", { name: "Next page" });
  expect(document.activeElement).toBe(search());
  next.focus();
  fireEvent.click(next);
  const result = await screen.findByRole("button", { name: "远景.png" });
  expect(document.activeElement).toBe(search());
  result.focus();
  fireEvent.keyDown(result, { key: "Escape" });
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Choose from library · Person image"));
  expect(select).not.toHaveBeenCalled();
});

it("recovers a busy list read without starting an import or generation", async () => {
  const invoke = vi.fn<Invoke>().mockRejectedValueOnce("visual_assets_busy").mockResolvedValueOnce(first);
  const { select } = browse(libraryRequest(invoke, "workspace"));
  await waitFor(() => expect(screen.getByText("云.png")).toBeTruthy());
  click("Cancel selection");
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls[0][1].request).toMatchObject({ kind: "list", after: 0 });
  expect(invoke.mock.calls[1]).toEqual(invoke.mock.calls[0]);
  expect(select).not.toHaveBeenCalled();
});

it.each([
  ["a previous page", { assets: first.page.assets, next: null }],
  ["duplicate IDs", { assets: [...second.page.assets, ...second.page.assets], next: null }],
  ["a missing cursor", { assets: second.page.assets }],
  ["a fractional cursor", { assets: second.page.assets, next: 42.5 }],
  ["a cursor preceding the last item", { assets: second.page.assets, next: 41 }],
] as const)("rejects %s and retries only the requested page", async (_, page) => {
  const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ libraryId: "test", page }).mockResolvedValueOnce(second);
  const { select } = browse(request);
  await screen.findByText("云.png");
  click("Next page");
  await screen.findByRole("alert");
  expect(screen.queryByText("云.png")).toBeNull();
  expect(screen.queryByText("远景.png")).toBeNull();
  click("Try again");
  await screen.findByText("Image selection page 2");
  expect(request.mock.calls[2]).toEqual(request.mock.calls[1]);
  expect(select).not.toHaveBeenCalled();
});

it.each([
  ["foreign library", { ...first, libraryId: "other" }],
  ["missing image", second],
] as const)("keeps the picker open after an import lookup returns a %s", async (_, lookup) => {
  const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ assetId: 3 }).mockResolvedValueOnce(lookup);
  const { select, pending } = browse(request);
  await screen.findByText("云.png");
  click("Choose new image · Person image");
  await waitFor(() => expect(pending).toHaveBeenLastCalledWith(false));
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("Check the library before importing again");
  expect(request.mock.calls.map(([r]) => r.kind)).toEqual(["list", "import", "list"]);
  click("云.png");
  expect(select).toHaveBeenCalledWith(first.page.assets[0]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([{ assetId: 0 }, { assetId: 3, libraryId: "other" }])(
  "does not look up an invalid import receipt %j", async receipt => {
    const request = vi.fn<LibraryRequest>().mockResolvedValueOnce(first).mockResolvedValueOnce(receipt);
    const { select } = browse(request);
    await screen.findByText("云.png");
    click("Choose new image · Person image");
    await screen.findByRole("alert");
    expect(select).not.toHaveBeenCalled();
    expect(request.mock.calls.map(([r]) => r.kind)).toEqual(["list", "import"]);
  },
);
