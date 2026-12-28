import { useLayoutEffect, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import type { Invoke } from "./AssetLibrary";
import type { ImportItem } from "./ImportResults";
import { referenceMessage } from "./ReferenceSource";

function importError(reason: unknown) {
  const code = String(reason);
  if (code.includes("visual_assets_batch_limit")) return t("Select up to 16 images at a time.");
  if (code.includes("visual_assets_busy")) {
    return t("The visual library is busy. Wait for the current task to finish, then refresh.");
  }
  return t(referenceMessage(
    reason,
    "Image import failed. Use a static PNG, JPEG or WebP within 24 MiB and 4096 pixels per side.",
  ));
}

export function useLibraryImports(
  invoke: Invoke,
  gallery: { workspaceId: string; libraryId: string | undefined },
  reloadLibrary: () => void,
  setError: (message: string) => void,
) {
  const [receipt, setReceipt] = useState<{ items: ImportItem[]; previous: boolean }>();
  const [importing, setImporting] = useState(false);
  const owner = useRef<{ gallery: typeof gallery; pending: boolean } | null>(null);

  useLayoutEffect(() => {
    owner.current = { gallery, pending: false };
    setReceipt(undefined);
    setImporting(false);
    return () => { owner.current = null; };
  }, [gallery]);

  async function importImages(kind: "importBatch" | "importReferences") {
    const attempt = owner.current;
    if (attempt?.gallery !== gallery || attempt.pending) return;
    attempt.pending = true;
    setImporting(true);
    setError("");
    // Keep the same items and active filter until a new batch has actual outcomes.
    setReceipt(last => last && { ...last, previous: true });
    try {
      const { items } = await invoke("visual_assets_control", {
        workspaceId: gallery.workspaceId, request: { kind },
      }) as { items?: ImportItem[] };
      if (owner.current !== attempt || !items?.length) return;
      setReceipt({ items, previous: false });
      if (items.some(item => item.status === "imported" || item.status === "unconfirmed")) {
        reloadLibrary();
      }
    } catch (reason) {
      if (owner.current === attempt) setError(importError(reason));
    } finally {
      if (owner.current === attempt) {
        attempt.pending = false;
        setImporting(false);
      }
    }
  }

  return { importing, receipt, importImages };
}
