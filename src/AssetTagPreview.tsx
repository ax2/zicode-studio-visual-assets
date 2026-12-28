import { t } from "@zicode/studio-sdk";

// Match native/src/tags.rs: the 16-entry limit precedes deduplication, and
// a character is a Unicode scalar, not a UTF-16 code unit or grapheme cluster.
export function previewTagChanges(previous: string[], text: string) {
  const entries = text.split(/[,，]/)
    .map(part => part.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, ""))
    .filter(Boolean);
  const unique = new Set<string>();
  const duplicates = new Set<string>();
  const tooLong: number[] = [];
  const invalidChars: number[] = [];

  for (const [index, tag] of entries.entries()) {
    if ([...tag].length > 32) tooLong.push(index + 1);
    if (/[\p{Cc}\p{Cs}]/u.test(tag)) invalidChars.push(index + 1);
    if (unique.has(tag)) duplicates.add(tag);
    unique.add(tag);
  }

  const next = [...unique];
  return {
    count: entries.length,
    next,
    added: next.filter(tag => !previous.includes(tag)),
    removed: previous.filter(tag => !unique.has(tag)),
    duplicates: [...duplicates],
    tooLong,
    invalidChars,
    invalid: entries.length > 16 || tooLong.length > 0 || invalidChars.length > 0,
  };
}

export function AssetTagPreview({ preview }: { preview: ReturnType<typeof previewTagChanges> }) {
  const { count, next, added, removed, duplicates, tooLong, invalidChars, invalid } = preview;
  return (
    <>
      <p className="ui-muted">
        {t("{count} / 16 entries · {unique} distinct tags")
          .replace("{count}", String(count)).replace("{unique}", String(next.length))}
      </p>
      {invalid && (
        <div role="alert">
          {count > 16 && <p>{t("Enter up to 16 tags, including duplicates.")}</p>}
          {tooLong.length > 0 && <p>
            {t("Over 32 characters at positions {positions}.").replace("{positions}", tooLong.join(", "))}
          </p>}
          {invalidChars.length > 0 && <p>
            {t("Remove control or invalid characters at positions {positions}.")
              .replace("{positions}", invalidChars.join(", "))}
          </p>}
        </div>
      )}
      {!invalid && <>
        {!added.length && !removed.length && <p>{t("No tags will change.")}</p>}
        {added.length > 0 && <p>{t("Tags to add")} · <bdi translate="no">{added.join(" · ")}</bdi></p>}
        {removed.length > 0 && <p>
          {next.length ? t("Tags to remove") : t("Remove all tags")} · <bdi translate="no">{removed.join(" · ")}</bdi>
        </p>}
      </>}
      {duplicates.length > 0 && <p>
        {t("Duplicates kept once")} · <bdi translate="no">{duplicates.join(" · ")}</bdi>
      </p>}
    </>
  );
}
