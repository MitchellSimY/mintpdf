import Icon from "./Icon";

/** Shown wherever AI output appears or is offered. Change the wording here only. */
export const AI_WARNING = "AI Results may be incorrect. Use AI responses with caution.";

/**
 * "banner": a highlighted box for prominent places.
 * "inline": a small note, e.g. under each answer.
 */
export default function AiWarning({
  variant = "inline",
  className = "",
}: {
  variant?: "banner" | "inline";
  className?: string;
}) {
  if (variant === "banner") {
    return (
      <p
        role="note"
        className={`text-caption flex items-start gap-2 rounded-(--radius-md) border border-(--color-warning)/40 bg-(--color-warning)/10 px-3 py-2 text-(--color-text-primary) ${className}`}
      >
        <Icon name="alert" size={15} className="mt-px shrink-0 text-(--color-warning)" />
        <span>{AI_WARNING}</span>
      </p>
    );
  }
  return (
    <p role="note" className={`text-footnote flex items-start gap-1.5 text-(--color-text-secondary) ${className}`}>
      <Icon name="alert" size={12} className="mt-px shrink-0 text-(--color-warning)" />
      <span>{AI_WARNING}</span>
    </p>
  );
}
