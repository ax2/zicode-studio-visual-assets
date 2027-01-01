import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isImeComposing, t } from "@zicode/studio-sdk";
import { SemanticMatches, type Hit } from "./SemanticMatches";
import type { Invoke } from "./AssetLibrary";

type Model = { provider: string; model: string; name: string; endpoint: string };
type RankingInput = { query: string; concepts: string[] };
type SearchResult = {
  revision: number;
  concepts: string[];
  matches: Hit[];
  started: number;
  modelMs?: number;
  localMs: number;
};

function SearchTiming({ result }: { result: SearchResult }) {
  const [totalMs, setTotalMs] = useState(0);
  // Stop at the DOM commit for this result, before any optional thumbnail request.
  useLayoutEffect(() => {
    setTotalMs(performance.now() - result.started);
  }, [result]);
  return (
    <details className="ui-muted">
      <summary>{t("Time to results")} · {Math.round(totalMs)} ms</summary>
      {result.modelMs !== undefined && <>
        <p>{t("Model request")} · {Math.round(result.modelMs)} ms</p>
        <p>{t("Includes time waiting for confirmation. Model service time is unavailable.")}</p>
      </>}
      <p>{t("Local ranking")} · {Math.round(result.localMs)} ms</p>
    </details>
  );
}

export function SemanticSearch({
  invoke,
  workspaceId,
  sceneId,
  libraryId,
  revision = 0,
}: {
  invoke: Invoke;
  workspaceId: string;
  sceneId?: string;
  libraryId: string;
  revision?: number;
}) {
  const [models, setModels] = useState<Model[]>([]);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [pendingRanking, setPendingRanking] = useState<RankingInput | null>(null);

  const [preview, setPreview] = useState<number | null>(null);
  const stale = result !== null && result.revision !== revision;
  const latestRevision = useRef(revision);
  useLayoutEffect(() => { latestRevision.current = revision; }, [revision]);
  const lifecycle = useRef(0);
  useEffect(() => () => { lifecycle.current += 1; }, []);
  const composing = useRef(false);
  const reviewOnRelease = useRef(false);
  const hasSearchInput = query.trim().length > 0;
  const canReview = !busy && hasSearchInput;
  const request = useCallback(
    (value: Record<string, unknown>) =>
      invoke("visual_assets_control", { workspaceId, request: value }),
    [invoke, workspaceId],
  );
  async function perform(load: boolean) {
    if (busy || (load && !sceneId)) return;
    const started = performance.now();
    let modelMs: number | undefined;
    const epoch = lifecycle.current;
    const current = () => lifecycle.current === epoch;
    // Updating a stale ranking reuses the confirmed terms, even for a model search.
    let ranking = load ? null : pendingRanking;
    if (!load && stale) ranking = { query: query.trim(), concepts: result.concepts };
    setBusy(true);
    setError("");
    try {
      if (load) {
        setSelected("");
        setPreview(null);
        setResult(null);
        setPendingRanking(null);
        const response = (await request({
          kind: "queryModel",
          sceneId,
          action: { kind: "catalog" },
        })) as { models: Model[] };
        if (!current()) return;
        setModels(response.models);
        if (!response.models.length) setError(t("No search models are configured for this scene."));
        return;
      }
      if (!ranking && !selected) ranking = { query: query.trim(), concepts: [] };
      if (!ranking) {
        const model = models[Number(selected)];
        const phrase = query.trim();
        if (!sceneId || !model || !phrase) return;
        const response = (await request({
          kind: "queryModel",
          sceneId,
          action: { kind: "expand", query: phrase, provider: model.provider, model: model.model },
        })) as { cancelled?: boolean; concepts: string[] };
        if (!current() || response.cancelled) return;
        modelMs = performance.now() - started;
        if (!Array.isArray(response.concepts)) throw Error("invalid_concepts");
        ranking = { query: phrase, concepts: response.concepts };
      }
      // Cancelling model review keeps the previous result. Ranking always replaces it.
      setPreview(null);
      if (!stale) setResult(null);
      const rankingRevision = latestRevision.current;
      const localStart = performance.now();
      const page = (await request({
        kind: "searchConcepts",
        libraryId,
        ...ranking,
      })) as { matches: Hit[] };
      if (!current()) return;
      const localMs = performance.now() - localStart;
      if (!Array.isArray(page.matches)) throw Error("invalid_matches");
      setPendingRanking(null);
      setResult({ revision: rankingRevision, concepts: ranking.concepts, matches: page.matches, started, localMs, modelMs });
    } catch (e) {
      if (!current()) return;
      setPreview(null);
      setResult(null);
      if (ranking) {
        setPendingRanking(ranking);
        setError(t(selected
          ? "Local search could not finish. Retry using the terms already returned by the model."
          : "Local search could not finish. Try again on this device."));
        return;
      }
      setError(
        t(
          String(e).includes("model_network_permission_required")
            ? "Allow network access for Visual assets in plugin permissions to use a search model."
            : "Model search failed. Check the model settings and try again.",
        ),
      );
    } finally {
      if (current()) setBusy(false);
    }
  }
  function reviewSearch() {
    if (canReview) void perform(false);
  }
  return (
    <details className="visual-assets-tool visual-assets-search-results">
      <summary>{t("Semantic search")}</summary>
      <p>{t(!selected
        ? "Search filenames and saved labels across this library without sending the phrase to a model. OCR text is not indexed automatically."
        : stale || pendingRanking
          ? "Reuse the previous search terms on this device without contacting the model again."
          : "Send a search phrase to the selected model, then rank matching filenames and labels on this device.")}</p>
      <div className="ui-toolbar">
        {sceneId && <button
          type="button"
          className="ui-button"
          aria-disabled={busy || undefined}
          onClick={() => void perform(true)}
        >
          {t("Load search models")}
        </button>}
        {models.length > 0 && (
          <select
            className="ui-input"
            aria-label={t("Search model")}
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setPendingRanking(null);
              setError("");
              setPreview(null);
              setResult(null);
            }}
          >
            <option value="">{t("On this device only")}</option>
            {models.map((m, i) => (
              <option key={JSON.stringify([m.provider, m.model])} value={String(i)}>
                {m.provider} · {m.name} · {m.endpoint}
              </option>
            ))}
          </select>
        )}
        <input
          className="ui-input"
          aria-label={t("Search phrase")}
          placeholder={t("Search phrase")}
          maxLength={64}
          value={query}
          readOnly={busy}
          onCompositionStart={() => {
            composing.current = true;
            reviewOnRelease.current = false;
          }}
          onCompositionEnd={() => { composing.current = false; }}
          onBlur={() => { reviewOnRelease.current = false; }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.repeat) return;
            const plainEnter = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
            reviewOnRelease.current = canReview && plainEnter && !isImeComposing(event.nativeEvent, composing.current);
            if (reviewOnRelease.current) event.preventDefault();
          }}
          onKeyUp={(event) => {
            if (event.key !== "Enter" || !reviewOnRelease.current) return;
            reviewOnRelease.current = false;
            // Open the native confirmation after release so a held key cannot repeat into it.
            if (!isImeComposing(event.nativeEvent, composing.current)) reviewSearch();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setPendingRanking(null);
            setError("");
            setPreview(null);
            setResult(null);
          }}
        />
        <button
          type="button"
          className="ui-button"
          disabled={!hasSearchInput}
          aria-disabled={busy || undefined}
          onClick={reviewSearch}
        >
          {t(stale ? "Refresh local results" : pendingRanking ? "Retry local search" : selected ? "Review model search" : "Search on this device")}
        </button>
      </div>
      {busy && <p role="status">{t("Loading...")}</p>}
      {error && <p role="alert">{error}</p>}
      {stale && <p role="status">{t("Library changed. Refresh on this device using the same search terms.")}</p>}
      {result && !stale && (
        <div>
          {result.concepts.length > 0 && <p>{result.concepts.join(" · ")}</p>}
          {result.matches.length ? (
            <SemanticMatches request={request} libraryId={libraryId} matches={result.matches}
              selected={preview} onSelect={setPreview} />
          ) : (
            <p>{t("No matching assets")}</p>
          )}
          <SearchTiming result={result} />
        </div>
      )}
    </details>
  );
}
