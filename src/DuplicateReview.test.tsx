import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Invoke } from "./AssetLibrary";
import { DuplicateReview } from "./DuplicateReview";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(),
  t: (value: string) => value === "Landscape" ? "横幅" : value,
}));
afterEach(cleanup);

function open(invoke: Invoke) {
  const view = render(<DuplicateReview workspaceId="work" libraryId="lib" invoke={invoke} />);
  fireEvent.click(screen.getByText("Review duplicate images"));
  fireEvent.click(screen.getByText("Check originals"));
  return view;
}

const a = { id: 1, name: "桥.png", digest: "A", tags: ["雨天"] };
const b = { id: 2, name: "桥.png", digest: "B" };
const first = { libraryId: "lib", page: { assets: [a, b], next: 2 } };

it("groups across pages by digest and distinguishes missing copies, annotations and sources", async () => {
  const invoke = vi
    .fn<Invoke>()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ relative: null, problem: null })
    .mockResolvedValueOnce({ relative: null, problem: null })
    .mockResolvedValueOnce({
      libraryId: "lib",
      page: {
        next: null,
        assets: [
          {
            ...a,
            id: 3,
            name: "副本.jpg",
            tags: [],
            referenced: true,
            vision: [{ approved: false, labels: ["hidden"] }],
          },
          { ...b, id: 4, name: "不同内容.png", previewLabels: ["天空"] },
        ],
      },
    })
    .mockResolvedValueOnce({ relative: "照片/副本.jpg", problem: "reference_source_missing" })
    .mockResolvedValueOnce({ relative: null, problem: null });
  open(invoke);
  await screen.findByText("2 groups · 4 entries · 1 unavailable");
  expect(invoke.mock.calls[3][1]).toEqual({
    workspaceId: "work",
    request: { kind: "list", duplicatesOnly: true, after: 2 },
  });
  expect(invoke.mock.calls[4][1].request).toEqual({
    kind: "checkDuplicate",
    libraryId: "lib",
    assetId: 3,
    digest: "A",
  });
  const groups = screen.getAllByText(/2 · 1 annotated/);
  expect(groups).toHaveLength(2);
  expect(screen.queryByText("天空")).toBeNull();
  for (const title of [...groups, screen.getByText(/Unavailable originals/)])
    fireEvent.click(title);
  await screen.findByText("天空");
  await waitFor(() =>
    expect(screen.getAllByText("Source file or folder is missing.")).toHaveLength(2),
  );
  expect(groups[0].closest("details")?.textContent).toContain("照片/副本.jpg");
  expect(groups[0].closest("details")?.textContent).not.toContain("不同内容.png");
  expect(groups[1].closest("details")?.textContent).toContain("天空");
  expect(screen.queryByText("hidden")).toBeNull();
});

it("discards late results after cancellation without reading the next file", async () => {
  let finish!: (result: unknown) => void;
  const invoke = vi
    .fn<Invoke>()
    .mockResolvedValueOnce(first)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ libraryId: "lib", page: { assets: [], next: null } });
  open(invoke);
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByText("Cancel scan"));
  expect(screen.getByText("Scan cancelled.")).toBeTruthy();
  fireEvent.click(screen.getByText("Check originals"));
  finish({ relative: null, problem: null });
  await screen.findByText("0 groups · 0 entries · 0 unavailable");
  expect(invoke).toHaveBeenCalledTimes(3);
});

it("does not count a cancelled copy check as an available copy or continue the scan", async () => {
  const invoke = vi.fn<Invoke>().mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ cancelled: true })
    .mockResolvedValueOnce({ relative: null, problem: null })
    .mockResolvedValueOnce({ libraryId: "lib", page: { assets: [], next: null } });
  open(invoke);
  await screen.findByText("Scan cancelled.");
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText("Copy availability")).toBeNull();
});

it("stops before reading another library", async () => {
  const invoke = vi.fn<Invoke>().mockResolvedValue({ ...first, libraryId: "other" });
  open(invoke);
  await screen.findByText(/Could not finish/);
  expect(invoke).toHaveBeenCalledTimes(1);
});

const filterText = (value: string) =>
  fireEvent.change(screen.getByLabelText("Filename, path or tag"), { target: { value } });
const filterStatus = (value: string) =>
  fireEvent.change(screen.getByLabelText("Copy availability"), { target: { value } });

it("keeps the same visible group expanded when a different copy becomes the first match", async () => {
  const assets = Array.from({ length: 52 }, (_, i) => ({
    ...a, id: i + 1, name: i === 51 ? "coast.png" : "sky-" + i + ".png",
  }));
  const invoke = vi.fn<Invoke>(async (_, { request }) => {
    const { kind, assetId } = request as { kind: string; assetId: number };
    if (kind === "list") return { libraryId: "lib", page: {
      assets: [...assets, { ...b, id: 53 }, { ...b, id: 54 }], next: null,
    } };
    return { relative: null, problem: assetId === 52 ? "reference_volume_offline" : null };
  });
  open(invoke);
  await screen.findByText("2 groups · 54 entries · 1 unavailable");
  filterText("coast");
  fireEvent.click(screen.getByText(/coast.png · 52/));
  const more = await screen.findByText("Show more copies");
  const list = screen.getByRole("list");
  list.scrollTop = 300;
  fireEvent.click(more);
  expect(list.scrollTop).toBe(300);
  const rows = () => screen.queryAllByRole("listitem");
  expect(rows()).toHaveLength(52);

  filterText("sky-");
  expect(screen.getByRole("list").scrollTop).toBe(0);
  expect(rows()).toHaveLength(52);
  expect(rows()[0].textContent).toContain("sky-0.png");
  expect(rows()[51].textContent).toContain("Other copy (no match)");
  filterText("");
  filterStatus("unavailable");
  expect(rows()[0].textContent).toContain("coast.png");
  filterStatus("available");
  expect(rows()[0].textContent).toContain("sky-0.png");
  expect(rows()).toHaveLength(52);
  fireEvent.click(screen.getByText("Clear report filters"));
  expect(rows()).toHaveLength(52);
  expect(invoke).toHaveBeenCalledTimes(55);
  fireEvent.click(screen.getByText("Check originals"));
  await screen.findByText("2 groups · 54 entries · 1 unavailable");
  expect(rows()).toHaveLength(0);
});

it("searches the entire report before both display limits and keeps comparison copies without rereading files", async () => {
  // The first 20 groups have two entries each. Group 21 spans both pages.
  const assets = Array.from({ length: 92 }, (_, index) => {
    const id = index + 1;
    return {
      id,
      name: id === 92 ? "Coast.png" : "副本-" + id + ".png",
      digest: String(id <= 40 ? Math.ceil(id / 2) : 21),
      ...(id === 92 && {
        referenced: true, tags: ["蓝调"], previewLabels: ["Landscape"],
        vision: [{ approved: true, labels: ["落日"] }, { approved: false, labels: ["草稿"] }],
      }),
    };
  });
  const invoke = vi.fn<Invoke>(async (_, { request }) => {
    const { kind, after, assetId } = request as { kind: string; after: number; assetId: number };
    if (kind === "list") {
      return {
        libraryId: "lib",
        page: { assets: assets.slice(after, after + 50), next: after === 0 ? 50 : null },
      };
    }
    if (kind !== "checkDuplicate") throw Error("unexpected action");
    return assetId === 92
      ? { relative: "Archive/Summer/Coast.png", problem: "reference_volume_offline" }
      : { relative: null, problem: null };
  });
  open(invoke);
  const original = "21 groups · 92 entries · 1 unavailable";
  await screen.findByText(original);
  expect(invoke).toHaveBeenCalledTimes(94);
  expect(screen.queryByText(/副本-41/)).toBeNull();
  expect(screen.getByText("Show more groups")).toBeTruthy();

  filterText("  coast.PNG ");
  const filtered = "Groups · 1 / Matching copies · 1 / All copies in matching groups · 52";
  expect(screen.getByText(filtered)).toBeTruthy();
  expect(screen.getByText(original)).toBeTruthy();
  expect(screen.queryByText("Show more groups")).toBeNull();
  fireEvent.click(screen.getByText("Coast.png · 52 · 1 annotated"));
  const hit = await screen.findByText("Matched copy");
  expect(hit.closest("li")).toBe(screen.getAllByRole("listitem")[0]);
  expect(hit.closest("li")?.textContent).toContain("Source drive is offline.");
  expect(hit.closest("li")?.textContent).toContain("蓝调 · 横幅 · 落日");
  expect(screen.getAllByText("Other copy (no match)")).toHaveLength(49);
  fireEvent.click(screen.getByText("Show more copies"));
  expect(screen.getAllByText("Other copy (no match)")).toHaveLength(51);
  expect(screen.getByText("副本-91.png")).toBeTruthy();

  for (const query of ["archive\\SUMMER", "蓝调", "横幅", "落日", "Linked original"]) {
    filterText(query);
    expect(screen.getByText(filtered)).toBeTruthy();
  }
  filterText("草稿");
  expect(screen.getByText("No duplicate groups match these filters.")).toBeTruthy();
  expect(screen.queryByText(/Coast.png/)).toBeNull();
  filterText("蓝调");
  filterStatus("available");
  // A hit and an available copy in different rows cannot satisfy both conditions.
  expect(screen.getByText("Groups · 0 / Matching copies · 0 / All copies in matching groups · 0")).toBeTruthy();
  filterStatus("unavailable");
  expect(screen.getByText(filtered)).toBeTruthy();
  filterText("");
  expect(screen.getByText(filtered)).toBeTruthy();
  filterStatus("available");
  expect(screen.getByText("Groups · 21 / Matching copies · 91 / All copies in matching groups · 92")).toBeTruthy();
  fireEvent.click(screen.getByText("Show more groups"));
  fireEvent.click(screen.getByText("副本-41.png · 52 · 1 annotated"));
  fireEvent.click(await screen.findByText("Show more copies"));
  expect(screen.getByText("Other copy (no match)").closest("li")?.textContent).toContain("Coast.png");
  filterText("not found");
  fireEvent.click(screen.getByText("Clear report filters"));
  expect(document.activeElement).toBe(screen.getByLabelText("Filename, path or tag"));
  expect(screen.getByDisplayValue("All copy statuses")).toBeTruthy();
  expect(screen.getByText("Show more groups")).toBeTruthy();
  expect(screen.getByText("Unavailable originals · 1")).toBeTruthy();
  expect(screen.queryByText(/All copies in matching groups/)).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(94);
});

it("resets filters on a new scan and never restores cancelled results over the replacement", async () => {
  let finish!: (value: unknown) => void;
  const available = { relative: null, problem: null };
  const invoke = vi.fn<Invoke>()
    .mockResolvedValueOnce({ libraryId: "lib", page: { assets: [a, { ...a, id: 2 }], next: null } })
    .mockResolvedValueOnce(available)
    .mockResolvedValueOnce(available)
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({
      libraryId: "lib",
      page: { assets: [{ ...b, name: "新图.png" }, { ...b, id: 3 }], next: null },
    })
    .mockResolvedValueOnce(available)
    .mockResolvedValueOnce(available);

  open(invoke);
  await screen.findByText(/桥.png · 2/);
  filterText("雨天");
  filterStatus("unavailable");
  expect(screen.getByText(/No duplicate groups/)).toBeTruthy();
  fireEvent.click(screen.getByText("Check originals"));
  expect(screen.queryByLabelText("Filename, path or tag")).toBeNull();
  fireEvent.click(screen.getByText("Cancel scan"));
  expect(screen.getByText("Scan cancelled.")).toBeTruthy();
  fireEvent.click(screen.getByText("Check originals"));
  await screen.findByText(/新图.png · 2/);
  finish(first);
  await waitFor(() => {
    expect(screen.queryByText(/桥.png · 2/)).toBeNull();
    expect(screen.getByDisplayValue("All copy statuses")).toBeTruthy();
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
    expect(invoke).toHaveBeenCalledTimes(7);
  });
});

it("describes isolated reports as thumbnail comparisons with simulated source data", async () => {
  const invoke = vi.fn<Invoke>().mockResolvedValue({ libraryId: "lib", page: { assets: [], next: null } });
  render(<DuplicateReview workspaceId="work" libraryId="lib" invoke={invoke} isolated />);
  fireEvent.click(screen.getByText("Review duplicate images"));
  expect(screen.getByText(/matching thumbnails and simulated sources/)).toBeTruthy();
  expect(screen.queryByText("Check originals")).toBeNull();
  fireEvent.click(screen.getByText("Check thumbnails"));
  await screen.findByText("0 groups · 0 entries · 0 unavailable");
  expect(screen.queryByRole("searchbox")).toBeNull();
});
