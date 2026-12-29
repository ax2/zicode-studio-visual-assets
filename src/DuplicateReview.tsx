import { useEffect, useRef, useState } from "react";
import { t } from "@zicode/studio-sdk";
import type { Asset, Invoke } from "./AssetLibrary";
import { DuplicateReviewResults, type Copy, type Report } from "./DuplicateReviewResults";

type Props = { invoke: Invoke; workspaceId: string; libraryId: string; isolated?: boolean };

async function scan(
  { invoke, workspaceId, libraryId }: Props,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const matches = new Map<string, Copy[]>();
  const unavailable: Copy[] = [];
  async function request(value: Record<string, unknown>) {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        const response = await invoke("visual_assets_control", { workspaceId, request: value });
        signal.throwIfAborted();
        return response;
      } catch (error) {
        if (String(error) !== "visual_assets_busy" || attempt >= 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
      }
    }
  }

  let after = 0;
  let count = 0;
  for (;;) {
    const result = (await request({ kind: "list", duplicatesOnly: true, after })) as {
      libraryId: string;
      page: { assets: Asset[]; next: number | null };
    };
    if (result.libraryId !== libraryId) throw Error("library changed");
    for (const item of result.page.assets) {
      const check = (await request({
        kind: "checkDuplicate",
        libraryId,
        assetId: item.id,
        digest: item.digest,
      })) as { cancelled?: boolean; relative: string | null; problem: string | null };
      if (check.cancelled) return null;
      const { relative, problem } = check;
      const labels = [
        ...new Set([
          ...(item.tags ?? []),
          ...(item.previewLabels ?? []).map(label => t(label)),
          ...(item.vision?.filter((v) => v.approved).flatMap((v) => v.labels) ?? []),
        ]),
      ];
      const source = item.archivedReference
        ? t("Archived original")
        : item.referenced
          ? t("Linked original")
          : t("Library copy");
      const location = relative ? source + " · " + relative : source;
      const copy = { id: item.id, name: item.name, location, labels, problem };
      if (problem) unavailable.push(copy);
      const group = matches.get(item.digest) ?? [];
      group.push(copy);
      matches.set(item.digest, group);
      progress(++count);
    }
    if (result.page.next === null) break;
    if (!(result.page.next > after)) throw Error("invalid cursor");
    after = result.page.next;
  }
  return { groups: Array.from(matches.values()), unavailable };
}

export function DuplicateReview(props: Props) {
  const active = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "running" | "cancelled" | "failed">("idle");
  const [count, setCount] = useState(0);
  const [report, setReport] = useState<Report>();
  useEffect(() => () => active.current?.abort(), []);

  function cancel() {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    setState("cancelled");
  }
  async function start() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState("running");
    setCount(0);
    setReport(undefined);
    try {
      const result = await scan(props, controller.signal, setCount);
      if (controller.signal.aborted) return;
      if (!result) {
        setState("cancelled");
        return;
      }
      setReport(result);
      setState("idle");
    } catch {
      if (!controller.signal.aborted) setState("failed");
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return (
    <details
      className="visual-assets-tool asset-copy-review"
      onToggle={(e) => {
        if (!e.currentTarget.open) cancel();
      }}
    >
      <summary>{t("Review duplicate images")}</summary>
      <p>
        {props.isolated
          ? t("Demo groups use matching thumbnails and simulated sources. Originals are not checked.")
          : t("Groups use original import hashes across the library. Unavailable copies are flagged. No files are changed.")}
      </p>
      <div className="ui-toolbar">
        {state === "running" ? (
          <button type="button" className="ui-button" onClick={cancel}>
            {t("Cancel scan")}
          </button>
        ) : (
          <button type="button" className="ui-button ui-button--primary" onClick={start}>
            {props.isolated ? t("Check thumbnails") : t("Check originals")}
          </button>
        )}
        <span role="status">
          {state === "running" && t("Checked {count} entries").replace("{count}", String(count))}
          {state === "cancelled" && t("Scan cancelled.")}
          {state === "failed" && (props.isolated
            ? t("Could not check thumbnails. Retry the scan.")
            : t("Could not finish checking originals. Retry the scan."))}
          {report &&
            t("{groups} groups · {count} entries · {missing} unavailable")
              .replace("{groups}", String(report.groups.length))
              .replace("{count}", String(count))
              .replace("{missing}", String(report.unavailable.length))}
        </span>
      </div>
      {report && report.groups.length > 0 && <DuplicateReviewResults report={report} isolated={props.isolated} />}
    </details>
  );
}
