import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Invoke } from "./AssetLibrary";
import { CreationReview } from "./CreationReview";
import { OutfitWorkspace } from "./OutfitWorkspace";
import type { OutfitPlan } from "./outfit-types";

vi.mock("@zicode/studio-sdk", async (load) => ({ ...await load<typeof import("@zicode/studio-sdk")>(), t: (value: string) => value }));
afterEach(cleanup);

const name = "样图-" + "longfilename".repeat(14) + ".png";
const person = { assetId: 19, name, sha256: "a".repeat(63) + "1" };
const clothing = { assetId: 7, name, sha256: "a".repeat(63) + "2" };
const plan: OutfitPlan = {
  libraryId: "library",
  digest: "plan-digest",
  settings: { baseUrl: "https://images.example.com", model: "test", requiresKey: false, size: "auto", quality: "auto" },
  input: { person: person.assetId, clothing: clothing.assetId, description: "Winter coat" },
  references: [clothing, person],
  prompt: "Prepared outfit prompt",
};

function checkRow(role: string, reference: typeof person) {
  const row = screen.getAllByRole("listitem").find(item => within(item).queryByText(role));
  expect(row).toBeDefined();
  const contents = within(row!);
  expect(contents.getByText("Library asset #" + reference.assetId)).toBeTruthy();
  expect(contents.getByText(name).getAttribute("translate")).toBe("no");
  expect(contents.getByText(reference.sha256)).toBeTruthy();
}

it("associates same-name files by ID in either order and keeps submission explicit", () => {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  const props = { isStyle: false, onSubmit, onCancel };
  const view = render(<CreationReview {...props} plan={plan} busy />);
  expect(screen.getByRole("list", { name: "Images to upload" })).toBeTruthy();
  expect(screen.getAllByText("Reference SHA-256")).toHaveLength(2);
  expect(screen.queryByText("Thumbnail SHA-256")).toBeNull();
  checkRow("Person image", person);
  checkRow("Clothing reference", clothing);
  const submit = () => screen.getByRole("button", { name: "Confirm upload and generate outfit" });
  fireEvent.click(submit());
  expect(onSubmit).not.toHaveBeenCalled();
  view.rerender(<CreationReview {...props} plan={{ ...plan, references: [person, clothing] }} busy={false} />);
  checkRow("Person image", person);
  checkRow("Clothing reference", clothing);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(submit());
  expect(onSubmit).toHaveBeenCalledOnce();
});

it("uses the source role for style and image-to-image, with no references for text-only plans", () => {
  const input = { ...plan.input, clothing: null };
  const single = { ...plan, references: [person], input };
  const props = { busy: false, onCancel: vi.fn(), onSubmit: vi.fn() };
  const view = render(<CreationReview {...props} plan={single} isStyle />);
  checkRow("Source image", person);
  expect(screen.queryByText("Person image")).toBeNull();
  const image: OutfitPlan = { ...single, input: { ...input, generation: { mode: "image", options: {} } } };
  view.rerender(<CreationReview {...props} plan={image} isStyle={false} />);
  checkRow("Source image", person);
  expect(screen.queryByText("Clothing reference")).toBeNull();
  const text: OutfitPlan = { ...plan, references: [],
    input: { ...input, person: null, generation: { mode: "text", options: {} } } };
  view.rerender(<CreationReview {...props} plan={text} isStyle={false} />);
  expect(screen.getByText("No reference image will be uploaded.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getByRole("button", { name: "Confirm and generate image" })).toBeTruthy();
  view.rerender(<CreationReview {...props} plan={text} isStyle={false} onSubmit={undefined} />);
  expect(screen.getByText("This plan uses no reference images.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(props.onSubmit).not.toHaveBeenCalled();
});

it("uses only prepared thumbnail digests offline and makes no further calls on review or cancellation", async () => {
  const imports = [person.assetId, clothing.assetId];
  const invoke = vi.fn<Invoke>(async (_, args) => {
    const request = args.request as { kind: string; after: number; action?: { kind: string } };
    if (request.kind === "import") return { assetId: imports.shift() };
    if (request.kind === "list") return { libraryId: plan.libraryId, page: { assets: [{ id: request.after + 1, name }], next: null } };
    if (request.kind === "preview") return { handle: "fixture" };
    if (request.kind === "readPreview") return { mimeType: "image/png", base64: "aW1hZ2U=" };
    if (request.action?.kind === "settings") return { libraryId: plan.libraryId, settings: plan.settings };
    if (request.action?.kind === "prepare") return { plan };
    throw Error("Unexpected model or library request");
  });
  render(<OutfitWorkspace invoke={invoke} workspaceId="test" isolated />);
  for (const label of ["Person image", "Clothing reference (optional)"]) {
    fireEvent.click(await screen.findByRole("button", { name: "Choose new image · " + label }));
    await screen.findByAltText(label);
  }
  fireEvent.change(screen.getByLabelText("Describe the new outfit"), { target: { value: plan.input.description } });
  invoke.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Review outfit generation" }));
  const review = within(await screen.findByRole("region", { name: "Offline plan preview" }));
  expect(review.getAllByText("Thumbnail SHA-256")).toHaveLength(2);
  expect(review.queryByText("Reference SHA-256")).toBeNull();
  expect(review.queryByText(/images.example.com/)).toBeNull();
  checkRow("Person image", person);
  checkRow("Clothing reference", clothing);
  expect(review.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(review.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("region", { name: "Offline plan preview" })).toBeNull();
  expect(invoke).toHaveBeenCalledOnce();
  expect(invoke.mock.calls[0][1].request).toMatchObject({
    kind: "creation", action: { kind: "prepare", input: plan.input },
  });
});
