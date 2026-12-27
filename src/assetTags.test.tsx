import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AssetTags } from "./AssetTags";

vi.mock("@zicode/studio-sdk", async (load) => ({
  ...await load<typeof import("@zicode/studio-sdk")>(),
  t: (value: string) => value,
}));
afterEach(cleanup);

function editor(tags: string[] = ["山景", "旧稿"]) {
  const onSave = vi.fn<(_: string[], tags: string[]) => Promise<void>>().mockResolvedValue(undefined);
  const onSaved = vi.fn();
  const props = { assetId: 3, name: "海岸.png", tags, disabled: false, onSave, onSaved, onFilter: vi.fn() };
  const view = render(<AssetTags {...props} />);
  const edit = () => screen.getByRole("button", { name: "Edit tags for 海岸.png" });
  fireEvent.click(edit());
  const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Tags separated by commas" });
  const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save tags" });
  const change = (value: string) => fireEvent.change(input, { target: { value } });
  return { input, save, change, edit, onSave, onSaved, props, view };
}

it("previews exact additions, removals and duplicates without writing and restores focus on cancel", () => {
  const { input, change, edit, onSave, onSaved } = editor();
  expect(document.activeElement).toBe(input);
  expect(screen.getByText("No tags will change.")).toBeTruthy();
  change(" 山景， 海岸, 海岸 ，,Sea,sea，Sea ");
  expect(screen.getByText("6 / 16 entries · 4 distinct tags")).toBeTruthy();
  expect(screen.getByText(/Tags to add/).textContent).toContain("海岸 · Sea · sea");
  expect(screen.getByText(/Tags to remove/).textContent).toContain("旧稿");
  expect(screen.getByText(/Duplicates kept once/).textContent).toContain("海岸 · Sea");
  change("山景，山景，旧稿");
  expect(screen.getByText("No tags will change.")).toBeTruthy();
  expect(screen.getByText(/Duplicates kept once/).textContent).toContain("山景");
  fireEvent.click(screen.getByText("Cancel"));
  expect(document.activeElement).toBe(edit());
  expect(onSave).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(edit());
  expect(screen.getByDisplayValue("山景, 旧稿")).toBeTruthy();
});

it("shows the full removal before an explicit save of the empty list", async () => {
  const { change, save, onSave, onSaved } = editor();
  change("");
  expect(screen.getByText(/Remove all tags/).textContent).toContain("山景 · 旧稿");
  expect(screen.getByText("0 / 16 entries · 0 distinct tags")).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(true));
  expect(onSave).toHaveBeenCalledExactlyOnceWith(["山景", "旧稿"], []);
});

it("blocks invalid form submits and counts raw entries before deduplication and Unicode scalars before saving", async () => {
  const { input, change, save, onSave, onSaved } = editor([]);
  const wide = "🌅".repeat(32);
  const entries = Array.from({ length: 15 }, (_, i) => "标签" + i);
  const invalid = [
    [[...entries, wide, wide].join("，"), "including duplicates"],
    ["正常，" + wide + "晨", "Over 32 characters at positions 2"],
    ["空格，山\n景,海\t岸", "invalid characters at positions 2, 3"],
    ["山\u007f景", "invalid characters at positions 1"],
    ["山\u0081景", "invalid characters at positions 1"],
  ];
  for (const [value, warning] of invalid) {
    change(value);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain(warning);
    expect(save.disabled).toBe(true);
    fireEvent.submit(input.form!);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
  }
  change([...entries, wide].join(","));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("16 / 16 entries · 16 distinct tags")).toBeTruthy();
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onSave).toHaveBeenCalledExactlyOnceWith([], [...entries, wide]);
});

it("does not submit while confirming IME candidates and sends the reviewed unique values on plain Enter", async () => {
  const { input, save, change, onSave, onSaved } = editor([]);
  fireEvent.compositionStart(input);
  change("海，hai");
  expect(save.disabled).toBe(true);
  expect(screen.getByText(/Finish typing/)).toBeTruthy();
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.submit(input.form!);
  change("海，海， 湾 ");
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", repeat: true });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText(/Duplicates kept once/).textContent).toContain("海");
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onSave).toHaveBeenCalledExactlyOnceWith([], ["海", "湾"]);
});

it("retains the original read version and visible draft when another edit wins", async () => {
  const { input, save, change, onSave, onSaved, props, view } = editor(["初版"]);
  change("二版");
  onSave.mockRejectedValueOnce(Error("visual_assets_tags_changed"));
  view.rerender(<AssetTags {...props} tags={["其他修改"]} />);
  expect(screen.getByText(/Tags to remove/).textContent).toContain("初版");
  fireEvent.click(save);
  await screen.findByText("Tags changed elsewhere. Refresh before editing again.");
  expect(input.value).toBe("二版");
  expect(onSave).toHaveBeenCalledExactlyOnceWith(["初版"], ["二版"]);
  expect(onSaved).not.toHaveBeenCalled();
});
