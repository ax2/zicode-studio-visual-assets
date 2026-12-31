import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale, type StudioModels, type StudioModelList } from "@zicode/studio-sdk";
import { StudioImage } from "./StudioImage";
import { setupVisualAssetsApp } from "./index";
import { type Invoke, VisualAssetsApp } from "./VisualAssetsApp";

const image = { baseUrl: "https://fixture.invalid", model: "image-only", requiresKey: false, size: "auto", quality: "auto" };
const config = { libraryId: "lib", settings: image, credentialConfigured: false };
const shared = { provider: "fixture", modelId: "text", name: "Sample", supportsImages: true, fingerprint: "one" };
const follows = { revision: "1", models: [shared], selection: null, effective: shared };

function service() {
  return {
    load: vi.fn<StudioModels["load"]>().mockResolvedValue(follows),
    openSettings: vi.fn(),
    select: vi.fn<StudioModels["select"]>().mockResolvedValue({ ...follows, revision: "2", selection: shared }),
    request: vi.fn<StudioModels["request"]>(),
  };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("confirms the selected alias once and rejects a provider URL without loading it", async()=>{
  const models=service();
  const image={...shared,name:"Ink",modelId:"art",kind:"image" as const};
  models.load.mockResolvedValue({...follows,models:[image],effective:image});
  models.request.mockResolvedValue({model:image,text:"https://fixture.invalid/image",usage:{},inherited:true});
  const confirm=vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValue(true);
  const lang=document.documentElement.lang;
  document.documentElement.lang="en";
  try {
    render(<StudioImage models={models}/>);
    await screen.findByText(/Ink/);
    change("Image prompt","lake");
    click("Review and generate");
    expect(models.request).not.toHaveBeenCalled();
    click("Review and generate");
    await screen.findByRole("alert");
    expect(models.request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      prompt:"lake",confirmed:true,fingerprint:shared.fingerprint,revision:"1"
    }));
    expect(screen.queryByRole("img")).toBeNull();
  } finally {document.documentElement.lang=lang;confirm.mockRestore();}
});

it("uses the injected Studio service with its revision, supports following default and never sends", async () => {
  setLocale("en");
  const models = service();
  const invoke = vi.fn<Invoke>(async () => config);
  const app = setupVisualAssetsApp({ models, invoke, getTarget: () => ({ workspaceId: "sample", sceneId: "scene" }) });
  const root = document.createElement("div");
  document.body.append(root);
  try {
    act(() => app.renderContent(root));
    expect(models.load).not.toHaveBeenCalled();
    click("Settings");
    await screen.findByLabelText("Model for Visual assets");
    click("Open Studio model settings");
    expect(models.openSettings).toHaveBeenCalledOnce();
    change("Model for Visual assets", screen.getByRole<HTMLOptionElement>("option", { name: /fixture/ }).value);
    expect(models.select).not.toHaveBeenCalled();
    click("Apply selection");
    await screen.findByText("Studio model selection saved.");
    expect(models.select).toHaveBeenCalledWith({ provider: "fixture", modelId: "text" }, "1");
    change("Model for Visual assets", "");
    models.select.mockResolvedValueOnce(follows);
    click("Apply selection");
    await screen.findByText("Studio model selection saved.");
    expect(models.select).toHaveBeenLastCalledWith(null, "2");
    expect(screen.getByDisplayValue("image-only")).toBeTruthy();
    expect(models.request).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    act(() => app.destroy());
    root.remove();
  }
});

it.each(["stale", "mismatch"])("requires refresh after a %s selection and does not silently replace a missing model", async failure => {
  setLocale("en");
  const models = service();
  if (failure === "stale") models.select.mockRejectedValueOnce(Error("stale"));
  else models.select.mockResolvedValueOnce(follows);
  render(<VisualAssetsApp invoke={async () => config} workspaceId="sample" models={models} />);
  click("Settings");
  await screen.findByLabelText("Model for Visual assets");
  change("Model for Visual assets", screen.getByRole<HTMLOptionElement>("option", { name: /fixture/ }).value);
  click("Apply selection");
  await screen.findByText(/Could not confirm/);
  expect(screen.queryByText("Apply selection")).toBeNull();
  models.load.mockResolvedValueOnce({ ...follows, selection: shared, models: [], effective: null });
  click("Refresh models");
  await screen.findByDisplayValue("Unavailable · text");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply selection" }).disabled).toBe(true);
  expect(models.select).toHaveBeenCalledOnce();
});

it("isolates late model replies after a scene switch and lets the new scene retry", async () => {
  setLocale("en");
  const models = service();
  let resolve!: (value: StudioModelList) => void;
  models.load.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockRejectedValueOnce(Error("offline"));
  const props = { models, invoke: async () => config, workspaceId: "sample" };
  const view = render(<VisualAssetsApp {...props} sceneId="first" />);
  click("Settings");
  await screen.findByDisplayValue("image-only");
  change("Image model ID", "local draft");
  view.rerender(<VisualAssetsApp {...props} sceneId="second" />);
  await screen.findByText(/Could not load Studio models/);
  await act(async () => resolve(follows));
  expect(screen.queryByLabelText("Model for Visual assets")).toBeNull();
  expect(screen.queryByDisplayValue("local draft")).toBeNull();
  click("Refresh models");
  await screen.findByLabelText("Model for Visual assets");
});

it("keeps failed saves editable and requires explicit discard without replaying a write", async () => {
  setLocale("en");
  const invoke = vi.fn<Invoke>().mockResolvedValueOnce(config).mockRejectedValueOnce(Error("offline"));
  render(<VisualAssetsApp invoke={invoke} workspaceId="sample" />);
  click("Settings");
  await screen.findByText(/Open Settings → Models/);
  await screen.findByDisplayValue("image-only");
  change("Image model ID", "pending");
  click("Save image model settings");
  await screen.findByRole("alert");
  click("Back");
  click("Keep editing");
  expect(screen.getByDisplayValue("pending")).toBeTruthy();
  click("Back");
  click("Discard and go back");
  expect(screen.getByText("Creation home")).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("reloads after an uncertain image save without losing the generation brief or reviving a plan", async () => {
  setLocale("en");
  const invoke = vi.fn<Invoke>()
    .mockResolvedValueOnce(config)
    .mockRejectedValueOnce(Error("receipt lost"))
    .mockResolvedValueOnce({ ...config, settings: { ...image, model: "confirmed by host" } });
  render(<VisualAssetsApp invoke={invoke} workspaceId="sample" />);
  click("Open workflow · Generate images");
  await screen.findByLabelText("Describe the image to create");
  change("Describe the image to create", "paper boat");
  click("Settings");
  change("Image model ID", "other");
  click("Save image model settings");
  await screen.findByRole("alert");
  click("Back");
  click("Discard and go back");
  await screen.findByText("confirmed by host");
  expect(screen.getByDisplayValue("paper boat")).toBeTruthy();
  expect(invoke.mock.calls.map(([, args]) => (args.request as { action: { kind: string } }).action.kind))
    .toEqual(["settings", "saveSettings", "settings"]);
});

it("exposes only read-only Studio settings in isolated mode without reading image credentials", () => {
  const models = service();
  const showSharedSettings = vi.fn();
  const invoke = vi.fn<Invoke>();
  render(<VisualAssetsApp isolated models={models} showSharedSettings={showSharedSettings} invoke={invoke} workspaceId="sample" />);
  click("设置");
  click("查看 Studio 设置");
  expect(showSharedSettings).toHaveBeenCalledOnce();
  expect(models.load).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("图像模型名称")).toBeNull();
  click("返回");
});
