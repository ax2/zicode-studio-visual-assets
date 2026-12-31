import { useCallback, useEffect, useRef, useState } from "react";
import type { StudioModelList, StudioModels } from "@zicode/studio-sdk";

// The optional image capability accepts only a reviewed prompt. Reference images,
// edits and multi-step jobs keep their own native permissions and task history.
export function StudioImage({models}:{models:StudioModels}) {
  const zh = document.documentElement.lang.startsWith("zh");
  const [route,setRoute]=useState<StudioModelList>();
  const [prompt,setPrompt]=useState("");
  const [result,setResult]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController | null>(null);
  const generation=useRef(0);
  const refresh=useCallback(async()=>{
    const id=++generation.current;
    setRoute(undefined);
    setError("");
    try {
      const next=await models.load();
      if (id===generation.current) setRoute(next);
    } catch {
      if(id===generation.current) setError(zh?"暂时无法读取图像模型。":"Image model unavailable.");
    }
  },[models,zh]);
  useEffect(()=>{
    void refresh();
    return ()=>{generation.current++;active.current?.abort();active.current=null;};
  },[refresh]);
  const model=route?.effective;
  const label=model ? [model.name,model.provider+" / "+model.modelId].join(" · ") :
    (zh?"请选择图像模型":"Choose an image model");
  async function renderImage() {
    if (!model || !route || active.current || !prompt.trim()) return;
    if (!window.confirm([zh?"发送以下描述生成一张图片？可能产生费用。":"Send this prompt to generate one image? Fees may apply.",label,prompt].join("\n\n"))) return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    setError("");
    try {
      const reply=await models.request({revision:route.revision,fingerprint:model.fingerprint,
        confirmed:true,prompt,signal:controller.signal});
      if(controller.signal.aborted) return;
      if(reply.model.fingerprint!==model.fingerprint || reply.text.length>12*1024*1024 ||
          !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(reply.text)) throw Error();
      setResult(reply.text);
    } catch {
      if (!controller.signal.aborted) setError(zh?"未获得有效图片，请刷新后核对模型。":"No valid image. Refresh and check the model.");
    } finally {
      if (active.current===controller) {active.current=null;setBusy(false);}
    }
  }
  return <section className="ui-card visual-settings-shared">
    <h3>{zh?"模型文生图":"Generate with an image alias"}</h3>
    <p translate="no">{label}</p>
    <label>{zh?"图片描述":"Image prompt"}
      <textarea className="ui-textarea" value={prompt} maxLength={4000} disabled={busy}
        onChange={event=>setPrompt(event.currentTarget.value)} />
    </label>
    <div className="ui-toolbar">
      <button type="button" className="ui-button ui-button--primary" disabled={!model || !prompt.trim() || busy}
        onClick={()=>void renderImage()}>{zh?"确认并生成":"Review and generate"}</button>
      <button type="button" className="ui-button" onClick={()=>models.openSettings()} disabled={busy}>{zh?"模型设置":"Model settings"}</button>
      <button type="button" className="ui-button" onClick={()=>void refresh()} disabled={busy}>{zh?"刷新选择":"Refresh selection"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {result && <figure><img src={result} alt={zh?"生成的图片":"Generated result"} width="320" />
      <figcaption><a href={result} download="studio.png">{zh?"下载图片":"Download PNG"}</a></figcaption></figure>}
  </section>;
}
