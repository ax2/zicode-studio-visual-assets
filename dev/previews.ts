// Only small, re-encoded previews cross the development bridge.
function canvas(w: number, h: number) {
  const output = document.createElement("canvas");
  output.width = w;
  output.height = h;
  return output.getContext("2d")!;
}
function encode(ctx: CanvasRenderingContext2D) {
  return ctx.canvas.toDataURL("image/png").split(",")[1];
}

export function examples() {
  return [
    ["山影 · Ridge.png", "#f3a571", "#653d63", "#25304b"],
    ["海湾 · Cove.png", "#aadcd7", "#46879b", "#18364c"],
    ["晨光 · Dawn.png", "#ecc5dc", "#ab7799", "#5b487e"],
  ].map(([name,sky,mid,near],seed) => {
    const c = canvas(384,256);
    const grad = c.createLinearGradient(0,0,0,230);
    grad.addColorStop(0,sky);
    grad.addColorStop(1,"#fff3cc");
    c.fillStyle = grad;
    c.fillRect(0,0,384,256);
    c.fillStyle="#fff6d9";
    c.beginPath(); c.arc(269-seed*74,77+seed*12,34,0,Math.PI*2); c.fill();
    for (const [layer,color] of [mid,near].entries()) {
      c.fillStyle=color;
      c.beginPath(); c.moveTo(0,256);
      for(let x=0;x<=384;x++) c.lineTo(x,145+layer*47+26*Math.sin(x/62+seed*2+layer*4)+15*Math.cos(x/30+layer*2));
      c.lineTo(384,256); c.fill();
    }
    return {name, seed, base64:encode(c)};
  });
}

export function chooseImages(multiple: boolean): Promise<File[]> {
  const input = document.createElement("input");
  input.type="file";
  input.accept="image/png,image/jpeg,image/webp";
  input.multiple=multiple;
  return new Promise(resolve => {
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function thumbnail(file: File) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 24*1024*1024) throw Error("invalid_image");
  const image = await createImageBitmap(file, {imageOrientation:"from-image"});
  try {
    if (Math.max(image.width,image.height)>4096) throw Error("invalid_image");
    const scale = Math.min(1,320/Math.max(image.width,image.height));
    const c = canvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
    c.drawImage(image,0,0,c.canvas.width,c.canvas.height);
    return encode(c);
  } finally { image.close(); }
}
