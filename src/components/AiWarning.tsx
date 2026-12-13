import Icon from "./Icon";

/** Shown wherever AI output appears or is offered. Change the wording here only. */
export const AI_WARNING = "AI Results may be incorrect. Use AI responses with caution.";

/** Shown in "Ask this PDF" when the document is too long for the model to read at once. */
export const LARGE_FILE_WARNING = "This is a large file, so AI answers may take a while and may not cover every page.";

/**
 * "banner": a highlighted box for prominent places.
 * "inline": a small note, e.g. under each answer.
 */
export default function AiWarning({
  variant = "inline",
  className = "",
  text = AI_WARNING,
}: {
  variant?: "banner" | "inline";
  className?: string;
  /** Defaults to AI_WARNING. */
  text?: string;
}) {
  if (variant === "banner") {
    return (
      <p
        role="note"
        className={`text-caption flex items-start gap-2 rounded-(--radius-md) border border-(--color-warning)/40 bg-(--color-warning)/10 px-3 py-2 text-(--color-text-primary) ${className}`}
      >
        <Icon name="alert" size={15} className="mt-px shrink-0 text-(--color-warning)" />
        <span>{text}</span>
      </p>
    );
  }
  return (
    <p role="note" className={`text-footnote flex items-start gap-1.5 text-(--color-text-secondary) ${className}`}>
      <Icon name="alert" size={12} className="mt-px shrink-0 text-(--color-warning)" />
      <span>{text}</span>
    </p>
  );
}
