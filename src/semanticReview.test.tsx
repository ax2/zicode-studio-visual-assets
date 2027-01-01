import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetLibrary, type Invoke } from "./AssetLibrary";
import { SemanticSearch } from "./SemanticSearch";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (s: string) => s }));
afterEach(cleanup);

const result = { matches: [
  { id: 4, name: "海岸.png", matched: ["海岸"] },
  { id: 8, name: "海岸.PNG", matched: ["海岸"] },
  { id: 12, name: "海岸线.png", matched: ["海岸"] },
] };
const png = { mimeType: "image/png", base64: "aW1hZ2U=" };

function search(phrase: string) {
  const field = screen.getByLabelText("Search phrase");
  fireEvent.change(field, { target: { value: phrase } });
  fireEvent.click(screen.getByRole("button", { name: "Search on this device" }));
}

it("keeps one preview in its own row, distinguishes duplicate filenames and discards late tickets", async () => {
  let finish!: (r: { handle: string }) => void;
  const invoke = vi.fn(async (_command: string, { request }) => {
    if (request.kind === "searchConcepts") return result;
    if (request.kind === "preview" && request.assetId === 4) return new Promise(resolve => { finish = resolve; });
    if (request.kind === "preview") return { handle: "eight" };
    return png;
  });
  render(<SemanticSearch invoke={invoke} workspaceId="w" libraryId="lib" />);
  fireEvent.click(screen.getByText("Semantic search"));
  search("海岸");
  const [first, second, last] = await screen.findAllByRole("listitem");
  const open = within(first).getByRole("button");
  const next = within(second).getByRole("button");
  expect(within(first).getByText("Library asset #4").id).toBe(open.getAttribute("aria-describedby"));
  expect(within(second).getByText("Library asset #8").id).toBe(next.getAttribute("aria-describedby"));
  expect(within(last).queryByText(/Library asset/)).toBeNull();
  fireEvent.click(open);
  fireEvent.click(next);
  const image = await within(second).findByRole("img");
  expect(document.getElementById(next.getAttribute("aria-controls")!)?.contains(image)).toBe(true);
  expect(next.getAttribute("aria-expanded")).toBe("true");
  expect(open.getAttribute("aria-expanded")).toBe("false");
  await act(async () => finish({ handle: "old" }));
  expect(screen.getByRole("img")).toBe(image);
  fireEvent.click(next);
  expect(screen.queryByRole("img")).toBeNull();
  expect(invoke.mock.calls.map(([, a]) => a.request.kind)).toEqual(["searchConcepts", "preview", "preview", "readPreview"]);
});

it("retries only the failed preview in the selected row and closes it from the keyboard", async () => {
  const invoke = vi.fn().mockResolvedValueOnce(result).mockRejectedValueOnce(Error("busy"))
    .mockResolvedValueOnce({ handle: "new" }).mockResolvedValueOnce(png);
  render(<SemanticSearch invoke={invoke} workspaceId="w" libraryId="lib" />);
  fireEvent.click(screen.getByText("Semantic search"));
  search("海岸");
  const row = within((await screen.findAllByRole("listitem"))[1]);
  const button = row.getByRole("button");
  button.focus();
  fireEvent.click(button);
  const retry = await row.findByRole("button", { name: /Try again/ });
  retry.focus();
  fireEvent.click(retry);
  await row.findByRole("img");
  expect(invoke.mock.calls[2][1].request).toEqual({ kind: "preview", libraryId: "lib", assetId: 8, revision: 1 });
  expect(document.activeElement).toBe(button);
  fireEvent.keyDown(button, { key: "Escape", isComposing: true });
  expect(row.getByRole("img")).toBeTruthy();
  fireEvent.keyDown(button, { key: "Escape" });
  expect(screen.queryByRole("img")).toBeNull();
  expect(document.activeElement).toBe(button);
  expect(invoke).toHaveBeenCalledTimes(4);
});

it("retires an empty ranking only after a successful tag edit, keeping the phrase through filters", async () => {
  let saved = false;
  let fail = true;
  const invoke = vi.fn<Invoke>(async (_, { request }) => {
    const req = request as { kind: string };
    switch (req.kind) {
      case "list":
        return { libraryId: "lib", localSearchAvailable: true, page: {
          assets: [{ id: 4, name: "海岸.png", digest: "d", tags: saved ? ["码头"] : [] }], next: null,
        } };
      case "setTags":
        if (fail) throw Error("unavailable");
        saved = true;
        return {};
      case "searchConcepts":
        return { matches: saved ? [{ id: 4, name: "海岸.png", matched: ["码头"] }] : [] };
      case "preview": return { handle: "test" };
      case "readPreview": return png;
      default: throw Error("unexpected");
    }
  });
  render(<AssetLibrary invoke={invoke} workspaceId="w" isolated />);
  fireEvent.click(await screen.findByText("Semantic search"));
  search("码头");
  await screen.findByText("No matching assets");
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.click(await screen.findByLabelText("Edit tags for 海岸.png"));
  fireEvent.change(screen.getByLabelText("Tags separated by commas"), { target: { value: "码头" } });
  fireEvent.click(screen.getByText("Save tags"));
  await screen.findByText("Could not save tags. Try again.");
  expect(screen.getByText("No matching assets")).toBeTruthy();
  fail = false;
  fireEvent.click(screen.getByText("Save tags"));
  await screen.findByRole("button", { name: "码头" });
  expect(screen.queryByText("No matching assets")).toBeNull();
  expect(screen.queryByText(/Time to results/)).toBeNull();
  expect((screen.getByLabelText("Search phrase") as HTMLInputElement).value).toBe("码头");
  expect(invoke.mock.calls.filter(([, a]) => (a.request as { kind: string }).kind === "searchConcepts")).toHaveLength(1);
  fireEvent.click(screen.getByText("Refresh local results"));
  await screen.findByRole("button", { name: "海岸.png" });
});

it("rejects late rankings and reuses the reviewed terms locally across changes, errors and retry", async () => {
  let finish!: (r: typeof result) => void;
  let local = 0;
  const invoke = vi.fn(async (_, { request }) => {
    if (request.action?.kind === "catalog") return { models: [{ provider: "test", model: "m", name: "Test", endpoint: "offline" }] };
    if (request.action?.kind === "expand") return { concepts: ["海岸"] };
    if (request.kind === "preview") return { handle: "test" };
    if (request.kind === "readPreview") return png;
    if (++local === 1) return new Promise(resolve => { finish = resolve; });
    if (local === 2) throw Error("busy");
    return result;
  });
  const view = (revision: number) =>
    <SemanticSearch invoke={invoke} workspaceId="w" sceneId="s" libraryId="lib" revision={revision} />;
  const { rerender } = render(view(1));
  fireEvent.click(screen.getByText("Semantic search"));
  fireEvent.click(screen.getByText("Load search models"));
  fireEvent.change(await screen.findByLabelText("Search model"), { target: { value: "0" } });
  const field = screen.getByLabelText("Search phrase");
  fireEvent.change(field, { target: { value: "海边" } });
  fireEvent.click(screen.getByText("Review model search"));
  await waitFor(() => expect(local).toBe(1));
  rerender(view(2));
  await act(async () => finish(result));
  expect(screen.getByText(/without contacting the model again/)).toBeTruthy();
  expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  fireEvent.click(screen.getByText("Refresh local results"));
  fireEvent.click(await screen.findByText("Retry local search"));
  fireEvent.click(await screen.findByText("海岸.png"));
  await screen.findByRole("img");
  expect(screen.queryByText(/Model request ·/)).toBeNull();
  rerender(view(3));
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  expect(screen.queryByText(/Time to results/)).toBeNull();
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.keyUp(field, { key: "Enter" });
  await screen.findByText("海岸.png");
  const calls = invoke.mock.calls.map(([, a]) => a.request);
  expect(calls.filter(r => r.action?.kind === "expand")).toHaveLength(1);
  expect(calls.filter(r => r.kind === "searchConcepts")).toEqual(Array(4).fill({
    kind: "searchConcepts", libraryId: "lib", query: "海边", concepts: ["海岸"],
  }));
  rerender(view(4));
  fireEvent.change(field, { target: { value: "new" } });
  expect(screen.getByText("Review model search")).toBeTruthy();
  expect(screen.queryByText("Refresh local results")).toBeNull();
});

it("uses the library revision at local dispatch when tags change during model confirmation", async () => {
  let confirm!: (r: { concepts: string[] }) => void;
  const invoke = vi.fn(async (_, { request }) => {
    if (request.action?.kind === "catalog") return { models: [{ provider: "test", model: "m", name: "Test", endpoint: "offline" }] };
    if (request.action?.kind === "expand") return new Promise(resolve => { confirm = resolve; });
    return result;
  });
  const view = (revision: number) =>
    <SemanticSearch invoke={invoke} workspaceId="w" sceneId="s" libraryId="lib" revision={revision} />;
  const { rerender } = render(view(1));
  fireEvent.click(screen.getByText("Semantic search"));
  fireEvent.click(screen.getByText("Load search models"));
  fireEvent.change(await screen.findByLabelText("Search model"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Search phrase"), { target: { value: "海边" } });
  fireEvent.click(screen.getByText("Review model search"));
  rerender(view(2));
  await act(async () => confirm({ concepts: ["海岸"] }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByText("Refresh local results")).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(3);
});
