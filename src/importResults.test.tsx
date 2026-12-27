import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type Invoke, AssetLibrary } from "./AssetLibrary";
import { type ImportItem, ImportResults } from "./ImportResults";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(),
  t: (value: string) => value,
}));
afterEach(cleanup);

function receipt() {
  return within(screen.getByRole("region", { name: "Image import results" }));
}

function positions() {
  return receipt().getAllByRole("listitem").map((row) => row.textContent?.split(" · ")[0]);
}

function filter(name: string) {
  const button = receipt().getByRole("button", { name });
  fireEvent.click(button);
  expect(receipt().getAllByRole("button", { pressed: true })).toEqual([button]);
}

it("sorts notices by original position and distinguishes same-name files without mutating a receipt", () => {
  const name = "同名.png";
  const items: ImportItem[] = [
    { name, position: 4, status: "unconfirmed" },
    { name, position: 3, status: "failed" },
    { name, position: 1, status: "imported", duplicateOf: { id: 19, name: "old-{id}.png" } },
    { name, position: 2, status: "failed" },
    { name, position: 5, status: "notAttempted" },
    { name, position: 0, status: "imported" },
  ];
  render(<ImportResults items={items} />);
  expect(receipt().getByRole("status").textContent).toBe("Imported 2 of 6 images.");
  expect(positions()).toEqual(["#2", "#3", "#4", "#5", "#6"]);
  filter("Import failed (2)");
  expect(positions()).toEqual(["#3", "#4"]);
  filter("Import unconfirmed (1)");
  expect(positions()).toEqual(["#5"]);
  expect(receipt().getByText(/Check the library before retrying/)).toBeTruthy();
  filter("Not attempted (1)");
  expect(positions()).toEqual(["#6"]);
  expect(receipt().getByText(/Import stopped before this file/)).toBeTruthy();
  filter("Imported duplicates (1)");
  expect(positions()).toEqual(["#2"]);
  expect(receipt().getByText("同名.png · Same original as old-{id}.png (asset #19).")).toBeTruthy();
  filter("Imported without notices (1)");
  expect(positions()).toEqual(["#1"]);
  filter("All import notices (5)");
  expect(positions()).toEqual(["#2", "#3", "#4", "#5", "#6"]);
  expect(items.map((item) => item.position)).toEqual([4, 3, 1, 2, 5, 0]);
});

it("keeps one-based numbers and starts each new receipt on its notices even for identical files", () => {
  const items: ImportItem[] = [
    { name: "same.png", position: 1, status: "imported" },
    { name: "same.png", position: 2, status: "failed" },
  ];
  const { rerender } = render(<ImportResults items={items} />);
  expect(positions()).toEqual(["#2"]);
  filter("Imported without notices (1)");
  rerender(<ImportResults items={items} />);
  expect(positions()).toEqual(["#1"]);
  rerender(<ImportResults items={items.slice()} />);
  expect(positions()).toEqual(["#2"]);
  expect(receipt().getByRole("button", { name: "Import failed (1)", pressed: true })).toBeTruthy();
});

it("keeps successful batches compact and avoids redundant filters for a single outcome", () => {
  const { rerender } = render(
    <ImportResults items={[{ name: "ok.png", position: 1, status: "imported" }]} />,
  );
  expect(receipt().getByRole("status").textContent).toBe("Imported 1 of 1 images.");
  expect(receipt().queryByRole("button")).toBeNull();
  expect(receipt().queryByRole("list")).toBeNull();
  rerender(<ImportResults items={[{ name: "a.png", position: 1, status: "failed" }]} />);
  expect(receipt().getByRole("status").textContent).toBe("Imported 0 of 1 images.");
  expect(positions()).toEqual(["#1"]);
  expect(receipt().queryByRole("button")).toBeNull();
});

it("counts a duplicate as imported and keeps its notice visible even when every import succeeds", () => {
  render(
    <ImportResults items={[
      { name: "a.png", position: 1, status: "imported" },
      { name: "b.png", position: 2, status: "imported", duplicateOf: { name: "a.png", id: 5 } },
    ]} />,
  );
  expect(receipt().getByRole("status").textContent).toBe("Imported 2 of 2 images.");
  expect(positions()).toEqual(["#2"]);
  filter("Imported without notices (1)");
  expect(positions()).toEqual(["#1"]);
  filter("Imported duplicates (1)");
  expect(positions()).toEqual(["#2"]);
});

it("does not invoke the host when switching filters from the library", async () => {
  const invoke = vi.fn<Invoke>(async (_command, args) => {
    const request = args.request as { kind: string };
    if (request.kind === "list") return { libraryId: "library", page: { assets: [], next: null } };
    if (request.kind === "backupStatus") return { job: null };
    if (request.kind === "importBatch") {
      return {
        items: [
          { name: "a.png", position: 1, status: "failed" },
          { name: "b.png", position: 2, status: "notAttempted" },
        ],
      };
    }
    throw Error("unexpected request");
  });
  render(<AssetLibrary invoke={invoke} workspaceId="test" />);
  await screen.findByText("Import an image to start your visual library.");
  fireEvent.click(screen.getByRole("button", { name: "Import images" }));
  await screen.findByText("Imported 0 of 2 images.");
  invoke.mockClear();
  filter("Not attempted (1)");
  filter("Import failed (1)");
  filter("All import notices (2)");
  expect(invoke).not.toHaveBeenCalled();
});
