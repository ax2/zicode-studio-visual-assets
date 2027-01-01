import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ContactSheet, SheetChoice } from "./ContactSheet";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(), t: (key: string) => key,
}));
afterEach(cleanup);

function start() {
  const invoke = vi.fn().mockResolvedValue({ digest: "png", base64: "YWJj" });
  render(<ContactSheet workspaceId="work" libraryId="lib" invoke={invoke} disabled={false}>
    <SheetChoice asset={{ id: 17, name: "Coast.png" }} />
    <SheetChoice asset={{ id: 83, name: "Coast.png" }} />
    <SheetChoice asset={{ id: 9, name: "Sky.png" }} />
  </ContactSheet>);
  fireEvent.click(screen.getByText("Create contact sheet"));
  const boxes = screen.getAllByRole("checkbox");
  fireEvent.click(boxes[0]);
  return { invoke, boxes };
}

it("links same-name sheet rows and gallery choices by library ID without changing the export request", async () => {
  const { boxes, invoke } = start();
  expect(screen.queryByText(/Library asset/)).toBeNull();
  fireEvent.click(boxes[1]);
  fireEvent.click(boxes[2]);
  const checkOrder = (ids: number[]) => {
    const rows = screen.getAllByRole("listitem");
    ids.forEach((id, index) => {
      const description = "Library asset #" + id;
      expect(within(rows[index]).getByText(description)).toBeTruthy();
      expect(within(rows[index]).getAllByRole("button", { description })).toHaveLength(3);
      const box = screen.getByRole("checkbox", { description });
      expect(box).toBe(boxes[id === 17 ? 0 : 1]);
      expect(box.closest("label")?.textContent).toContain(description);
    });
    expect(screen.queryByText("Library asset #9")).toBeNull();
  };
  checkOrder([17, 83]);
  fireEvent.click(screen.getByText("Preview contact sheet"));
  fireEvent.load(await screen.findByAltText("Contact sheet preview"));
  fireEvent.keyDown(screen.getByRole("button", { name: /Move later in sheet · 1/ }), { key: "ArrowDown", altKey: true });
  checkOrder([83, 17]);
  expect(screen.queryByAltText("Contact sheet preview")).toBeNull();
  fireEvent.click(screen.getByText("Preview contact sheet"));
  await screen.findByAltText("Contact sheet preview");
  expect(invoke.mock.calls.map(([, args]) => args.request)).toEqual([
    { kind: "contactSheet", libraryId: "lib", ids: [17, 83, 9] },
    { kind: "contactSheet", libraryId: "lib", ids: [83, 17, 9] },
  ]);
  fireEvent.click(boxes[0]);
  expect(screen.queryByText(/Library asset/)).toBeNull();
});

it.each(["Clear selection", "Remove"])("returns focus to selection mode after %s empties the order", action => {
  const { invoke } = start();
  const button = screen.getByText(action);
  button.focus();
  fireEvent.click(button);
  expect(screen.queryByRole("listitem")).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Exit selection"));
  expect(invoke).not.toHaveBeenCalled();
});

it("keeps focus on a remaining remove button or the checkbox used to deselect", () => {
  const { boxes, invoke } = start();
  fireEvent.click(boxes[1]);
  const remove = screen.getAllByText("Remove")[0];
  remove.focus();
  fireEvent.click(remove);
  expect(document.activeElement).toBe(screen.getByText("Remove"));
  boxes[1].focus();
  fireEvent.click(boxes[1]);
  expect(document.activeElement).toBe(boxes[1]);
  expect(invoke).not.toHaveBeenCalled();
});
