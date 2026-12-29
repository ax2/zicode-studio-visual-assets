import { useCallback, useState } from "react";
import { t } from "@zicode/studio-sdk";
import { ManuscriptSource, type ManuscriptEvidence } from "./NovelChapterPicker";
import { type ModelPlan, ModelPlanFields } from "./NovelModelPlan";
import { type CharacterRequest, type RecordPage, useCharacterRecords } from "./useCharacterRecords";

type Job = {
  id: string;
  state: string;
  plan: ModelPlan;
  result: { text: string } | null;
  archivedDraftId: string | null;
};

export function citationKey({ workspaceId, notebookId, chapterId, revision, line, quote }: ManuscriptEvidence) {
  return JSON.stringify([workspaceId, notebookId, chapterId, revision, line, quote]);
}

function reviewKey(job: Job) {
  return JSON.stringify([job.id, job.plan.digest, citationKey(job.plan.evidence), job.result?.text]);
}

type Comparison = { original: string; text: string };

function TextChanges(props: Comparison) {
  const [open, setOpen] = useState(false);
  if (props.original === props.text) return null;
  return (
    <div className="visual-novel-changes">
      <button type="button" className="ui-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t("Compare changes")}
      </button>
      {open && <ChangedPassage {...props} />}
    </div>
  );
}

// One span from the first to the last edit. Keep emoji and combining marks together.
function ChangedPassage({ original, text }: Comparison) {
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;
  const split = (value: string) => segmenter
    ? Array.from(segmenter.segment(value), part => part.segment)
    : Array.from(value);
  const before = split(original);
  const after = split(text);
  const limit = Math.min(before.length, after.length);
  let start = 0;
  while (start < limit && before[start] === after[start]) start++;
  let end = 0;
  while (end < limit - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  // Include shared letters when an edit starts or ends inside a Latin word.
  const insideWord = (parts: string[], index: number) =>
    /^\p{Script=Latin}/u.test(parts[index - 1] ?? "") && /^\p{Script=Latin}/u.test(parts[index] ?? "");
  while (start && (insideWord(before, start) || insideWord(after, start))) start--;
  while (end && (insideWord(before, before.length - end) || insideWord(after, after.length - end))) end--;
  const passage = (parts: string[]) => parts.slice(start, parts.length - end).join("");
  const removed = passage(before);
  const added = passage(after);
  return (
    <>
      <p>{t("From the first edit to the last")}</p>
      {removed && <p>{t("Original passage")}<del>{removed}</del></p>}
      {added && <p>{t("Revised passage")}<ins>{added}</ins></p>}
    </>
  );
}

function ReviewJob({
  job,
  request,
  onSaved,
  disabled,
  review,
  onReview,
}: {
  job: Job;
  request: CharacterRequest;
  onSaved: () => void;
  disabled: boolean;
  review?: string;
  onReview: (text: string) => void;
}) {
  const text = review ?? job.result?.text ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [draftId] = useState(() => crypto.randomUUID());
  async function checkOrCancel(cancel: boolean) {
    setBusy(true);
    setError("");
    try {
      if (cancel) {
        const result = (await request({
          kind: "modelJob",
          action: { kind: "cancel", id: job.id },
        })) as { cancelRequested: boolean };
        setStatusMessage(
          t(
            result.cancelRequested
              ? "Cancellation requested. The provider may already have received this request."
              : "This process has no active request to cancel.",
          ),
        );
        setActive(false);
      } else {
        const result = (await request({
          kind: "modelJob",
          action: { kind: "status", id: job.id },
        })) as { active: boolean; job: Job | null };
        if (result.job && result.job.state !== job.state) onSaved();
        setActive(result.active);
        setStatusMessage(
          t(
            result.active
              ? "This request is active in Studio."
              : "No active request in this process. The remote outcome is unknown.",
          ),
        );
      }
    } catch {
      setError(t("Could not read saved model tasks."));
    } finally {
      setBusy(false);
    }
  }
  async function adopt() {
    setBusy(true);
    setError("");
    try {
      await request({
        kind: "modelJob",
        action: { kind: "adopt", selection: { jobId: job.id, draftId, text } },
      });
      onSaved();
    } catch (reason) {
      const code = String(reason);
      setError(
        t(
          code.includes("model_already_adopted")
            ? "This task is already saved as a draft that cannot be reused with this edit or workspace. The current text is not saved; copy it before refreshing tasks."
            : code.includes("chapter_changed")
            ? "The chapter changed. Prepare a draft from the new revision."
            : code.includes("revision_changed")
              ? "The character version changed. Review it before preparing a new draft."
              : "Could not save the reviewed model suggestion.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>
        {job.plan.evidence.chapterTitle} · {job.plan.model.model} ·{" "}
        {job.archivedDraftId
          ? t("Saved as draft")
          : job.state === "ready"
            ? t("Ready for review")
            : job.state === "rejected"
              ? t("Suggestion unavailable")
              : t("Outcome unknown")}
      </summary>
      <ManuscriptSource evidence={job.plan.evidence} />
      <ModelPlanFields plan={job.plan} />
      {job.state === "unknown" && (
        <>
          <button
            type="button"
            className="ui-button"
            disabled={disabled || busy}
            onClick={() => void checkOrCancel(false)}
          >
            {t("Check request status")}
          </button>
          {active && (
            <button
              type="button"
              className="ui-button"
              disabled={disabled || busy}
              onClick={() => void checkOrCancel(true)}
            >
              {t("Cancel active request")}
            </button>
          )}
          {statusMessage && <p role="status">{statusMessage}</p>}
        </>
      )}
      {job.result?.text && (
        <>
          <h4>{t("Original model suggestion")}</h4>
          <p className="visual-assets-backup-path">{job.result.text}</p>
        </>
      )}
      {job.state === "ready" && !job.archivedDraftId && job.result && (
        <>
          <label>
            {t("Author's reviewed text")}
            <textarea
              className="ui-textarea"
              value={text}
              maxLength={4000}
              disabled={busy || disabled}
              onChange={(e) => onReview(e.target.value)}
            />
          </label>
          <TextChanges original={job.result.text} text={text} />
          <button
            type="button"
            className="ui-button"
            disabled={busy || disabled || !text.trim()}
            onClick={() => void adopt()}
          >
            {t("Save reviewed text as a draft")}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

export function NovelModelHistory({
  characterId,
  request,
  onSaved,
  disabled,
}: {
  characterId: string;
  request: CharacterRequest;
  onSaved: () => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <section>
      <button
        type="button"
        className="ui-button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setLoaded(true);
          setOpen(!open);
        }}
      >
        {t("Saved model tasks")}
      </button>
      <div hidden={!open}>
        {loaded && (
          <History
            key={characterId}
            characterId={characterId}
            request={request}
            onSaved={onSaved}
            disabled={disabled}
          />
        )}
      </div>
    </section>
  );
}

function History({
  characterId,
  request,
  onSaved,
  disabled,
}: {
  characterId: string;
  request: CharacterRequest;
  onSaved: () => void;
  disabled: boolean;
}) {
  const read = useCallback(
    async (before?: number) =>
      (await request({
        kind: "modelJob",
        action: { kind: "history", characterId, before },
      })) as RecordPage<Job, number>,
    [characterId, request],
  );
  const records = useCharacterRecords(read);
  const [reviews, setReviews] = useState<{ owner: CharacterRequest; values: Map<string, string> }>(() => ({ owner: request, values: new Map() }));
  return (
    <>
      <button
        type="button"
        className="ui-button"
        disabled={disabled || records.loading}
        onClick={records.reload}
      >
        {t("Refresh model tasks")}
      </button>
      {records.error && <p role="alert">{t("Could not read saved model tasks.")}</p>}
      {records.page?.entries.length === 0 && <p>{t("No saved model tasks.")}</p>}
      {records.page?.entries.map((job) => {
        const key = reviewKey(job);
        return (
          <ReviewJob
            key={key + job.state}
            job={job}
            review={reviews.owner === request ? reviews.values.get(key) : undefined}
            onReview={(text) => setReviews((current) => {
              const values = new Map(current.owner === request ? current.values : undefined);
              values.set(key, text);
              return { owner: request, values };
            })}
            request={request}
            disabled={disabled || records.loading}
            onSaved={() => {
              records.reload();
              onSaved();
            }}
          />
        );
      })}
      {records.page?.next != null && (
        <button
          type="button"
          className="ui-button"
          disabled={disabled || records.loading}
          onClick={() => void records.more()}
        >
          {t("Load older model tasks")}
        </button>
      )}
    </>
  );
}

export function ArchivedSuggestion({
  id,
  evidence,
  text,
  request,
  disabled,
}: {
  id: string;
  evidence: ManuscriptEvidence;
  text: string;
  request: CharacterRequest;
  disabled: boolean;
}) {
  const [source, setSource] = useState<{ plan: ModelPlan; result: { text: string } }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const result = (await request({ kind: "modelSource", id })) as {
        source: { plan: ModelPlan; result: { text: string } } | null;
      };
      const plan = result.source?.plan;
      if (!plan || citationKey(plan.evidence) !== citationKey(evidence) ||
          typeof result.source?.result?.text !== "string" || !result.source.result.text.trim() ||
          typeof plan.prompt !== "string" || typeof plan.model?.model !== "string") {
        throw new Error("Invalid archived source");
      }
      setSource(result.source);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {source ? (
        <>
          <h4>{t("Original model suggestion")}</h4>
          <p className="visual-assets-backup-path">{source.result.text}</p>
          <TextChanges original={source.result.text} text={text} />
          <ModelPlanFields plan={source.plan} />
        </>
      ) : (
        <button
          type="button"
          className="ui-button"
          disabled={disabled || busy}
          onClick={() => void load()}
        >
          {t("View archived model source")}
        </button>
      )}
      {error && <p role="alert">{t("Could not read archived model source.")}</p>}
    </>
  );
}
