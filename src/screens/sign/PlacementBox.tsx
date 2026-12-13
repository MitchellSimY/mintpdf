import { useRef } from "react";
import Icon from "../../components/Icon";
import type { DisplayRect } from "../../lib/pdfOps";

interface PlacementBoxProps {
  rect: DisplayRect;
  imageUrl: string;
  /** Image width / height, kept while resizing. */
  aspect: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (rect: DisplayRect) => void;
  onDelete: () => void;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * A signature on the page. Position and size are fractions of the page, so the
 * box stays put when the window is resized. Drag to move, drag the corner to
 * resize, arrow keys to nudge, Delete to remove.
 */
export default function PlacementBox({
  rect,
  imageUrl,
  aspect,
  selected,
  onSelect,
  onChange,
  onDelete,
}: PlacementBoxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    kind: "move" | "resize";
    x: number;
    y: number;
    start: DisplayRect;
    pageW: number;
    pageH: number;
  } | null>(null);

  const begin = (kind: "move" | "resize") => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const page = ref.current!.parentElement!.getBoundingClientRect();
    gesture.current = { kind, x: e.clientX, y: e.clientY, start: rect, pageW: page.width, pageH: page.height };
    ref.current!.setPointerCapture(e.pointerId);
    ref.current!.focus();
    onSelect();
  };

  const move = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = (e.clientX - g.x) / g.pageW;
    const dy = (e.clientY - g.y) / g.pageH;

    if (g.kind === "move") {
      onChange({
        ...g.start,
        x: clamp(g.start.x + dx, 0, 1 - g.start.width),
        y: clamp(g.start.y + dy, 0, 1 - g.start.height),
      });
      return;
    }
    // Resize from the bottom-right corner, keeping the image's proportions.
    const maxWidthPx = Math.min((1 - g.start.x) * g.pageW, (1 - g.start.y) * g.pageH * aspect);
    const widthPx = clamp((g.start.width + dx) * g.pageW, 32, maxWidthPx);
    onChange({ ...g.start, width: widthPx / g.pageW, height: widthPx / aspect / g.pageH });
  };

  const end = () => (gesture.current = null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onDelete();
      return;
    }
    const step = e.shiftKey ? 0.02 : 0.005;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    onChange({
      ...rect,
      x: clamp(rect.x + d[0], 0, 1 - rect.width),
      y: clamp(rect.y + d[1], 0, 1 - rect.height),
    });
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label="Signature. Drag to move, arrow keys to nudge, Delete to remove."
      onPointerDown={begin("move")}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      onFocus={onSelect}
      className={`absolute cursor-move touch-none outline-none ${
        selected ? "ring-2 ring-(--color-accent)" : "ring-1 ring-black/15 hover:ring-2 hover:ring-(--color-accent)"
      }`}
      style={{
        left: `${rect.x * 100}%`,
        top: `${rect.y * 100}%`,
        width: `${rect.width * 100}%`,
        height: `${rect.height * 100}%`,
      }}
    >
      <img src={imageUrl} alt="" draggable={false} className="pointer-events-none h-full w-full" />
      {selected && (
        <>
          <button
            aria-label="Remove signature"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onDelete}
            className="absolute -top-3 -right-3 flex h-6 w-6 items-center justify-center rounded-full bg-(--color-error) text-white shadow-(--shadow-md)"
          >
            <Icon name="close" size={12} strokeWidth={3} />
          </button>
          <span
            aria-hidden="true"
            onPointerDown={begin("resize")}
            className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-(--color-accent) shadow-(--shadow-md)"
          />
        </>
      )}
    </div>
  );
}
