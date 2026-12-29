import { digest, type Library } from "./library";

export type ContactRequest = {
  kind: "contactSheet";
  libraryId: string;
  ids: number[];
  confirmedDigest?: string;
};

// The standalone host has only re-encoded thumbnails. Never ask it for names or paths.
export async function contactSheet(library: Library, request: ContactRequest, zh: boolean) {
  const { ids, libraryId, confirmedDigest } = request;
  if (!ids.length || ids.length > 16 || new Set(ids).size !== ids.length) throw Error("invalid_selection");
  const columns = Math.ceil(Math.sqrt(ids.length));
  const canvas = document.createElement("canvas");
  canvas.width = columns * 240;
  canvas.height = Math.ceil(ids.length / columns) * 192;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#192132";
  ctx.font = "bold 18px sans-serif";
  ctx.textAlign = "center";
  for (const [index, assetId] of ids.entries()) {
    const x = (index % columns) * 240 + 120;
    const y = Math.floor(index / columns) * 192;
    try {
      const { handle } = await library({ kind: "preview", libraryId, assetId, revision: 1 }) as { handle: string };
      const { base64 } = await library({ kind: "readPreview", handle }) as { base64: string };
      const image = new Image();
      image.src = "data:image/png;base64," + base64;
      await image.decode();
      const scale = Math.min(224 / image.width, 144 / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, x - w / 2, y + 80 - h / 2, w, h);
      ctx.fillText(String(index + 1), x, y + 176);
    } catch {
      throw Error("contact_sheet_missing_" + (index + 1));
    }
  }
  const png = canvas.toDataURL("image/png");
  const base64 = png.split(",")[1];
  const hash = await digest(Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
  if (confirmedDigest === undefined) return { digest: hash, base64 };
  if (confirmedDigest !== hash) throw Error("contact_sheet_changed");
  if (!window.confirm(zh ? "下载由缩略图生成的联系表 PNG？" : "Download the PNG made from thumbnails?"))
    return { cancelled: true };
  const link = document.createElement("a");
  link.href = png;
  link.download = "contact-sheet.png";
  link.click();
  return { saved: true };
}
