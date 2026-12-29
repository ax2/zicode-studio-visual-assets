import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value,
}));
afterEach(cleanup);

const receipt = () => screen.queryByRole("region", { name: "Image import results" });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
// Rendering the receipt and refreshing the list are separate updates.
const waitForRefresh = (read: ReturnType<typeof vi.fn>, count: number) => waitFor(() => {
  expect(read).toHaveBeenCalledTimes(count);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reference images" }).disabled).toBe(false);
});
const batch = () => ({ items: [
  { name: "bad.png", position: 0, status: "failed" },
  { name: "good.png", position: 1, status: "imported" },
] });

async function start() {
  let libraryId = "one";
  const read = vi.fn(() => ({ libraryId, page: { assets: [], next: null } }));
  const pick = vi.fn<() => Promise<unknown>>().mockResolvedValueOnce(batch());
  const invoke: Invoke = async (_, args) => {
    switch ((args.request as { kind: string }).kind) {
      case "list": return read();
      case "backupStatus": return { job: null };
      case "importBatch":
      case "importReferences": return pick();
      default: throw Error("unexpected request");
    }
  };
  const show = (workspaceId: string) => <AssetLibrary {...{ workspaceId, invoke }} />;
  const view = render(show("original"));
  await screen.findByText("Import an image to start your visual library.");
  click("Import images");
  await screen.findByText("Imported 1 of 2 images.");
  await waitForRefresh(read, 2);
  click("Imported without notices (1)");
  expect(read).toHaveBeenCalledTimes(2);
  return { read, pick, workspace: (id: string) => view.rerender(show(id)),
    switchLibrary: () => { libraryId = "two"; click("Refresh"); } };
}

it("retains positions and the selected filter through pending, cancelled, empty and rejected attempts", async () => {
  const { read, pick } = await start();
  const check = () => {
    expect(receipt()).toBeTruthy();
    const panel = within(receipt()!);
    expect(panel.getByRole("button", { name: "Imported without notices (1)", pressed: true })).toBeTruthy();
    expect(panel.getByRole("listitem").textContent).toContain("#2");
    expect(panel.getByText("good.png")).toBeTruthy();
    expect(panel.getByText("Previous import results")).toBeTruthy();
  };
  let finish!: (result: unknown) => void;
  pick.mockReturnValueOnce(new Promise(done => { finish = done; }));
  click("Reference images");
  check();
  click("Import images");
  expect(pick).toHaveBeenCalledTimes(2);
  await act(async () => finish({ cancelled: true }));
  check();
  pick.mockResolvedValueOnce({ items: [] });
  await act(async () => { click("Import images"); });
  check();
  pick.mockRejectedValueOnce(Error("visual_assets_batch_limit"));
  click("Import images");
  await screen.findByText("Select up to 16 images at a time.");
  check();
  expect(read).toHaveBeenCalledTimes(2);

  pick.mockResolvedValueOnce(batch());
  click("Reference images");
  await screen.findByText(/bad.png/);
  await waitForRefresh(read, 3);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText("Previous import results")).toBeNull();
  expect(within(receipt()!).getByRole("listitem").textContent).toContain("#1");
  expect(read).toHaveBeenCalledTimes(3);
});

it("drops the receipt on a library replacement within the same workspace", async () => {
  const { switchLibrary } = await start();
  await act(async () => { switchLibrary(); });
  expect(receipt()).toBeNull();
});

it.each(["success", "failure"])("ignores a late %s after a workspace round trip", async outcome => {
  const { read, pick, workspace } = await start();
  let finish!: () => void;
  pick.mockReturnValueOnce(new Promise((resolve, reject) => {
    finish = () => outcome === "success" ? resolve(batch()) : reject(Error("visual_assets_busy"));
  }));
  click("Import images");
  await act(async () => { workspace("other"); });
  await act(async () => { workspace("original"); });
  expect(receipt()).toBeNull();
  const reads = read.mock.calls.length;
  await act(async () => finish());
  expect(receipt()).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(read).toHaveBeenCalledTimes(reads);
});
