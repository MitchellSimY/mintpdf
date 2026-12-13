import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { PdfFile } from "../../contexts/WorkspaceContext";
import PageImage from "../../components/PageImage";
import Icon, { type IconName } from "../../components/Icon";

export interface PageItem {
  key: string;
  fileId: string;
  pageIndex: number;
  /** Extra rotation chosen by the user (degrees). */
  rotation: number;
  selected: boolean;
}

interface PageCardProps {
  item: PageItem;
  file: PdfFile;
  position: number;
  /** Colour tag shown when pages come from several files. */
  fileColor?: string;
  onToggle: (key: string, extend: boolean) => void;
  onRotate: (key: string, delta: number) => void;
  onDuplicate: (key: string) => void;
  onDelete: (key: string) => void;
}

function Action({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`flex h-7 w-7 items-center justify-center rounded-full border border-(--color-border) bg-(--color-surface) shadow-(--shadow-md) transition-colors hover:bg-(--color-surface-hover) ${
        danger ? "hover:text-(--color-error)" : ""
      }`}
    >
      <Icon name={icon} size={13} />
    </button>
  );
}

export default function PageCard({
  item,
  file,
  position,
  fileColor,
  onToggle,
  onRotate,
  onDuplicate,
  onDelete,
}: PageCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.key });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group relative ${isDragging ? "z-10 opacity-60" : ""}`}
    >
      <div
        {...attributes}
        {...listeners}
        role="checkbox"
        aria-checked={item.selected}
        aria-label={`Page ${position}${fileColor ? ` from ${file.name}` : ""}`}
        onClick={(e) => onToggle(item.key, e.shiftKey)}
        onKeyDown={(e) => {
          // Space checks the page; Enter picks it up to move with the arrow keys (dnd-kit).
          if (e.key === " ") {
            e.preventDefault();
            onToggle(item.key, e.shiftKey);
          } else {
            listeners?.onKeyDown?.(e);
          }
        }}
        className={`cursor-grab overflow-hidden rounded-(--radius-md) border-2 transition-all active:cursor-grabbing ${
          item.selected
            ? "border-(--color-accent) shadow-(--shadow-md)"
            : "border-(--color-border) hover:border-(--color-border-strong)"
        }`}
      >
        <PageImage file={file} pageIndex={item.pageIndex} width={180} rotation={item.rotation} />

        <span
          className={`absolute top-2 left-2 flex h-5 w-5 items-center justify-center rounded border-2 ${
            item.selected
              ? "border-(--color-accent) bg-(--color-accent) text-(--color-accent-foreground)"
              : "border-black/30 bg-white/90" // sits on the white page in both themes
          }`}
        >
          {item.selected && <Icon name="check" size={12} strokeWidth={3} />}
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-center gap-1.5">
        {fileColor && <span className="h-2 w-2 rounded-full" style={{ background: fileColor }} />}
        <span className="text-footnote text-(--color-text-secondary)">{position}</span>
      </div>

      <div className="absolute -top-2 -right-2 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <Action icon="rotateCcw" label="Rotate left" onClick={() => onRotate(item.key, -90)} />
        <Action icon="rotateCw" label="Rotate right" onClick={() => onRotate(item.key, 90)} />
        <Action icon="copy" label="Duplicate page" onClick={() => onDuplicate(item.key)} />
        <Action icon="trash" label="Delete page" onClick={() => onDelete(item.key)} danger />
      </div>
    </div>
  );
}
