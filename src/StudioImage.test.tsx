import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale, type StudioModels } from "@zicode/studio-sdk";
import { VisualAssetsApp } from "./VisualAssetsApp";
import { StudioImage } from "./StudioImage";

const model = {
  name: "Fixture", alias: "Ink", provider: "test", modelId: "paint", kind: "image" as const,
  supportsImages: true, fingerprint: "local-id",
};
const route = { models: [model], selection: null, effective: model, revision: "1" };
const response = { model, text: "data:image/png;base64,iVBORw0KGgoAAA==", usage: {}, inherited: false };
function service() {
  return {
    load: vi.fn<StudioModels["load"]>().mockResolvedValue(route),
    request: vi.fn<StudioModels["request"]>().mockResolvedValue(response),
    openSettings: vi.fn(), select: vi.fn<StudioModels["select"]>(),
  };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const prompt = () => screen.getByLabelText<HTMLTextAreaElement>("Image prompt");
const describeImage = (value: string) => fireEvent.change(prompt(), { target: { value } });
const submit = () => click("Review and generate");

beforeEach(() => {
  setLocale("en");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLocale("zh-CN"); });

it("exposes a download only after image load and clears it when the prompt or confirmed attempt changes", async () => {
  const models = service();
  render(<StudioImage models={models} />);
  await screen.findByText(/test \/ paint/);
  describeImage("river");
  submit();
  const broken = await screen.findByRole("img");
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.error(broken);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  submit();
  fireEvent.load(await screen.findByRole("img"));
  expect(screen.getByRole("link").getAttribute("download")).toBe("studio.png");
  describeImage("hill");
  expect(screen.queryByRole("link")).toBeNull();
  submit();
  fireEvent.load(await screen.findByRole("img"));
  models.request.mockRejectedValueOnce(Error("offline"));
  submit();
  await screen.findByRole("alert");
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
  expect(prompt().value).toBe("hill");
});

it("retains a draft across settings, refreshes the route and isolates scene switches and late replies", async () => {
  const imageV1 = service();
  const models = { ...service(), imageV1 };
  const invoke = async () => ({ libraryId: "demo", settings: { model: "local", baseUrl: "", size: "auto", quality: "auto" } });
  const app = (sceneId: string) => <VisualAssetsApp workspaceId="w" sceneId={sceneId} models={models} invoke={invoke} isolated />;
  const view = render(app("a"));
  click("Open workflow · Generate images");
  await screen.findByText(/test \/ paint/);
  describeImage("river");
  click("Settings");
  click("Back");
  await screen.findByText(/test \/ paint/);
  expect(prompt().value).toBe("river");
  expect(imageV1.load).toHaveBeenCalledTimes(2);
  let deliver!: (value: typeof response) => void;
  imageV1.request.mockReturnValueOnce(new Promise(resolve => { deliver = resolve; }));
  submit();
  expect(imageV1.request).toHaveBeenCalledTimes(1);
  const signal = imageV1.request.mock.calls[0][0].signal;
  view.rerender(app("b"));
  await screen.findByText(/test \/ paint/);
  expect(signal?.aborted).toBe(true);
  await act(async () => deliver(response));
  expect(prompt().value).toBe("");
  expect(screen.queryByRole("img")).toBeNull();
  expect(models.request).not.toHaveBeenCalled();
});

it("does not accept a different model or permit a request with an invalidated selection", async () => {
  const models = service();
  models.request.mockResolvedValueOnce({ ...response, model: { ...model, modelId: "other" } });
  render(<StudioImage models={models} />);
  await screen.findByText(/test \/ paint/);
  describeImage("lake");
  submit();
  await screen.findByRole("alert");
  expect(screen.queryByRole("img")).toBeNull();
  models.load.mockResolvedValueOnce({ ...route, effective: null, selection: model, models: [] });
  click("Refresh selection");
  await screen.findByText("Choose an image model");
  submit();
  expect(models.request).toHaveBeenCalledTimes(1);
  expect(prompt().value).toBe("lake");
});
