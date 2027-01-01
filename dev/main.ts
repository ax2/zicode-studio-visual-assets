import { loadStudioSettings, showStudioSettings, standaloneModels } from "../sdk/standalone-settings";
import { setLocale } from "@zicode/studio-sdk";
import { setupVisualAssetsApp } from "../src";
import type { Invoke } from "../src/AssetLibrary";
import type { OutfitInput } from "../src/outfit-types";
import { memory, native, type LibraryRequest } from "./library";
import { duplicateDemo } from "./duplicateDemo";
import { chooseImages, examples, thumbnail } from "./previews";
import { contactSheet, type ContactRequest } from "./contactSheet";
import { relinkDemo } from "./relinkDemo";

const studio = await loadStudioSettings();
if (studio.theme) {
  document.documentElement.dataset.theme = studio.theme;
  document.documentElement.style.colorScheme = ["night", "midnight", "dawn"].includes(studio.theme) ? "dark" : "light";
}
const persistent = import.meta.env.MODE === "native";
const params = new URLSearchParams(location.search);
const scenario = persistent ? null : params.get("demo");
const base = persistent ? native : memory();
const demo = scenario === "relink" ? relinkDemo(base, examples()) : undefined;
const library = scenario === "duplicates" ? duplicateDemo(base) : demo?.library ?? base;
const zh = (params.get("lang") ?? studio.locale) !== "en";
setLocale(zh ? "zh-CN" : "en");
document.documentElement.lang = zh ? "zh-CN" : "en";
const language = document.querySelector<HTMLAnchorElement>("#language")!;
params.set("lang", zh ? "en" : "zh-CN");
language.href = "?" + params;
language.textContent = zh ? "English" : "简体中文";
document.querySelector("#mode")!.textContent = [
  persistent ? "Rust · SQLite" : zh ? "内存模式" : "Memory",
  demo ? (zh ? "模拟目录 · 仅更新示例引用" : "Synthetic folders · Sample references only")
    : zh ? "图库仅存缩略图 · 模型文生图须确认，可能收费" : "Thumbnails only · Image model requests require confirmation and may incur fees",
].join(" / ");

const workspaceId = "dev-visual-assets";
const settings = { baseUrl:"", model:"Offline preview", requiresKey:false, size:"1024x1024", quality:"auto" };
const invoke: Invoke = async (command, args) => {
  if (command !== "visual_assets_control" || args.workspaceId !== workspaceId) throw Error("invalid_scope");
  const request = args.request as Exclude<LibraryRequest, {kind:"addPreview"}> | ContactRequest | {kind:"import"|"importBatch"} |
    {kind:"creation"; action:{kind:string;input:OutfitInput}};
  if (request.kind === "contactSheet") return contactSheet(library, request, zh);
  if (request.kind === "list") return {
    ...await library(request) as object, contactSheetAvailable: true, localSearchAvailable: persistent,
  };
  if (request.kind === "creation") {
    const {action} = request;
    const {libraryId} = await library({kind:"list",after:0}) as {libraryId:string};
    if (action.kind === "settings") return {libraryId,settings,credentialConfigured:false};
    if (action.kind !== "prepare") throw Error("offline");
    const {input} = action;
    const references = [];
    for (const id of [input.person,input.clothing]) {
      if (id == null) continue;
      const result = await library({kind:"list",after:id-1}) as {page:{assets:Array<{id:number;name:string;digest:string}>}};
      const row = result.page.assets[0];
      if (row?.id !== id) throw Error("source_changed");
      references.push({assetId:id,name:row.name,sha256:row.digest});
    }
    return {plan:{libraryId, settings, input, references, digest:"offline", prompt:input.description,
      workflow:input.style ? "style" : input.generation ? (input.person ? "image-to-image" : "text-to-image") : "outfit"}};
  }
  if (request.kind === "import" || request.kind === "importBatch") {
    const files = await chooseImages(request.kind === "importBatch");
    if (!files.length) return {cancelled:true};
    if (files.length > 16) throw Error("visual_assets_batch_limit");
    const items = [];
    for (const [index,file] of files.entries()) {
      try {
        const saved = await library({kind:"addPreview",name:file.name,base64:await thumbnail(file)});
        if (request.kind === "import") return saved;
        items.push({position:index+1,name:file.name,status:"imported"});
      } catch (error) {
        if (request.kind === "import") throw error;
        items.push({position:index+1,name:file.name,status:"failed"});
      }
    }
    return {items};
  }
  return library(request as LibraryRequest);
};

const container = document.querySelector<HTMLElement>("#app")!;
async function start() {
  if (demo) await demo.seed();
  else for (const sample of examples()) await library({kind:"addPreview",...sample});
  const app = setupVisualAssetsApp({invoke,isolated:true,showSharedSettings:showStudioSettings,
    models:{...standaloneModels(), imageV1:standaloneModels("image")},getTarget:()=>({workspaceId})});
  app.renderContent(container);
  import.meta.hot?.dispose(()=>app.destroy());
}
async function startRecipes() {
  const { openRecipeEditors } = await import("./recipeEditors");
  document.querySelector("#mode")!.textContent = zh
    ? "合成配方 · 刷新或切换语言即重置 · 不调用模型"
    : "Sample recipes · Reloading or switching language resets changes · No model calls";
  language.href = "?demo=recipes&lang=" + (zh ? "en" : "zh-CN");
  const unmount = openRecipeEditors(container, zh);
  import.meta.hot?.dispose(unmount);
}

const recipeMode = !persistent && new URLSearchParams(location.search).get("demo") === "recipes";
void (recipeMode ? startRecipes() : start()).catch(() => {
  if (recipeMode) {
    container.textContent = zh ? "无法打开示例配方，请刷新页面。" : "Could not load sample recipes. Reload the page.";
    return;
  }
  container.textContent = zh ? "无法打开调试素材库，请检查调试目录和原生宿主。" : "Check the sandbox directory and native host.";
});
