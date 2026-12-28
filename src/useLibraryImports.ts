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
  workspaceId: string,
  libraryId: string | undefined,
  reloadLibrary: () => void,
  setError: (message: string) => void,
) {
  const [receipt, setReceipt] = useState<{ items: ImportItem[]; previous: boolean }>();
  const [importing, setImporting] = useState(false);
  const pending = useRef<object | undefined>(undefined);

  useLayoutEffect(() => {
    setReceipt(undefined);
    setImporting(false);
    return () => { pending.current = undefined; };
  }, [workspaceId, libraryId]);

  async function importImages(kind: "importBatch" | "importReferences") {
    if (pending.current) return;
    const attempt = {};
    pending.current = attempt;
    setImporting(true);
    setError("");
    // Keep the same items and active filter until a new batch has actual outcomes.
    setReceipt(last => last && { ...last, previous: true });
    try {
      const { items } = await invoke("visual_assets_control", {
        workspaceId, request: { kind },
      }) as { items?: ImportItem[] };
      if (pending.current !== attempt || !items?.length) return;
      setReceipt({ items, previous: false });
      if (items.some(item => item.status === "imported" || item.status === "unconfirmed")) {
        reloadLibrary();
      }
    } catch (reason) {
      if (pending.current === attempt) setError(importError(reason));
    } finally {
      if (pending.current === attempt) {
        pending.current = undefined;
        setImporting(false);
      }
    }
  }

  return { importing, receipt, importImages };
}
