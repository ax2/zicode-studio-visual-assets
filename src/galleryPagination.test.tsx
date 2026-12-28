import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";

vi.mock("@zicode/studio-sdk", async load => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (s: string) => s }));
afterEach(cleanup);

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const type = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } });
const notice = "Results still show the previous search. Search again to apply your changes.";

async function gallery() {
  const reads: Record<string, unknown>[] = [];
  const invoke: Invoke = async (_cmd, args) => {
    const r = args.request as { kind: string; after: number; query?: string; tag?: string };
    if (r.kind !== "list") throw Error("preview_unavailable");
    reads.push(r);
    const name = [r.query || "Any", r.tag || "All", r.after].join("/");
    return { libraryId: "sample", page: {
      assets: [{ id: r.after + 1, name, digest: "sample" }],
      next: r.after < 100 ? r.after + 50 : null,
    }};
  };
  render(<AssetLibrary invoke={invoke} isolated workspaceId="workspace" />);
  await screen.findByText("Any/All/0");
  const input = (name: string) => screen.getByRole<HTMLInputElement>("searchbox", { name });
  return { reads, filename: input("Search image filenames"), tag: input("Filter by tag") };
}

it("blocks the old next cursor and applies the new filename only on explicit search", async () => {
  const { reads, filename } = await gallery();
  type(filename, "样片");
  fireEvent.click(button("Search"));
  await screen.findByText("样片/All/0");
  type(filename, "海湾");
  expect(button("Next").disabled).toBe(true);
  fireEvent.click(button("Next"));
  expect(reads).toHaveLength(2);
  expect(screen.getByText(notice)).toBeTruthy();
  fireEvent.click(button("Search from first page"));
  await screen.findByText("海湾/All/0");
  expect(reads.at(-1)).toMatchObject({ query: "海湾", after: 0 });
  expect(screen.queryByText(notice)).toBeNull();
  expect(button("Next").disabled).toBe(false);
});

it("restores both applied terms and the exact middle page without another read", async () => {
  const { reads, filename, tag } = await gallery();
  type(filename, "样片");
  type(tag, "原稿");
  fireEvent.click(button("Search"));
  await screen.findByText("样片/原稿/0");
  fireEvent.click(button("Next"));
  await screen.findByText("样片/原稿/50");
  type(tag, "海岸");
  expect(button("Previous").disabled).toBe(true);
  expect(button("Next").disabled).toBe(true);
  type(filename, "其他");
  const previous = screen.getByRole("status");
  expect(within(previous).getByText("样片")).toBeTruthy();
  expect(within(previous).getByText("原稿")).toBeTruthy();
  expect(previous.textContent).not.toContain("其他");
  expect(previous.textContent).not.toContain("海岸");
  fireEvent.click(button("Restore search terms"));
  expect(screen.queryByRole("status")).toBeNull();
  expect(tag.value).toBe("原稿");
  expect(filename.value).toBe("样片");
  expect(button("Previous").disabled).toBe(false);
  expect(button("Next").disabled).toBe(false);
  expect(reads).toHaveLength(3);
  type(tag, " 原稿 ");
  expect(screen.queryByText(notice)).toBeNull();
  fireEvent.click(button("Next"));
  await screen.findByText("样片/原稿/100");
  expect(reads.at(-1)).toMatchObject({ tag: "原稿", query: "样片", after: 100 });
});

it("starts at zero for a new tag and retains duplicate filtering on clear", async () => {
  const { reads, filename, tag } = await gallery();
  type(filename, "样片");
  fireEvent.click(screen.getByRole("checkbox", { name: "Matching thumbnails" }));
  await screen.findByText("样片/All/0");
  fireEvent.click(button("Next"));
  await screen.findByText("样片/All/50");
  type(tag, "海岸");
  expect(screen.getByText(notice)).toBeTruthy();
  fireEvent.submit(filename.form!);
  await screen.findByText("样片/海岸/0");
  expect(reads.at(-1)).toMatchObject({ tag: "海岸", query: "样片", duplicatesOnly: true, after: 0 });
  type(filename, "");
  fireEvent.click(button("Clear search"));
  await screen.findByText("Any/All/0");
  expect(reads.at(-1)).toEqual({ kind: "list", query: undefined, duplicatesOnly: true, after: 0 });
  expect(within(screen.getByRole("navigation")).getByText("1")).toBeTruthy();
  expect(screen.queryByText(notice)).toBeNull();
});
