import { createContext, useContext, useState, type ReactNode } from "react";

export type TagDraft = { previous: string[]; text: string; saving?: boolean; error?: string };

function useDraftMap() {
  return useState(() => new Map<string, TagDraft>());
}

const DraftContext = createContext<ReturnType<typeof useDraftMap> | null>(null);

// The gallery owns edits while filtered or reloading tiles are unmounted.
export function TagDrafts({ children }: { children: ReactNode }) {
  const drafts = useDraftMap();
  return <DraftContext.Provider value={drafts}>{children}</DraftContext.Provider>;
}

export function useTagDraft(assetId: number, digest?: string) {
  const gallery = useContext(DraftContext);
  const [local, setLocal] = useState<TagDraft | null>(null);
  if (!gallery) return [local, setLocal] as const;

  const [drafts, update] = gallery;
  const key = JSON.stringify([assetId, digest]);
  function setDraft(draft: TagDraft | null) {
    update(current => {
      const next = new Map(current);
      if (draft) next.set(key, draft);
      else next.delete(key);
      return next;
    });
  }
  return [drafts.get(key) ?? null, setDraft] as const;
}
