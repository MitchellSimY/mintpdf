import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

export interface DrawPadHandle {
  clear: () => void;
  canvas: () => HTMLCanvasElement | null;
}

interface DrawPadProps {
  color: string;
  onChange: (hasInk: boolean) => void;
  ref?: Ref<DrawPadHandle>;
}

/** Canvas for drawing a signature with mouse, pen or touch. Lines are smoothed with curves. */
export default function DrawPad({ color, onChange, ref }: DrawPadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const points = useRef<{ x: number; y: number }[]>([]);
  const drawing = useRef(false);

  // Size the drawing surface for the screen's pixel density (at least 2x, for a crisp PDF).
  useEffect(() => {
    const canvas = canvasRef.current!;
    const scale = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = canvas.clientWidth * scale;
    canvas.height = canvas.clientHeight * scale;
  }, []);

  useImperativeHandle(ref, () => ({
    clear: () => {
      const c = canvasRef.current!;
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      onChange(false);
    },
    canvas: () => canvasRef.current,
  }));

  const toCanvas = (e: React.PointerEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const stroke = () => {
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    const pts = points.current;
    const scale = c.width / c.clientWidth;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.6 * scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // Curve through the midpoints of the last three points.
    const [a, b, c2] = pts.slice(-3).length === 3 ? pts.slice(-3) : [pts[0], pts[0], pts[1]];
    const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const m2 = { x: (b.x + c2.x) / 2, y: (b.y + c2.y) / 2 };
    ctx.beginPath();
    ctx.moveTo(m1.x, m1.y);
    ctx.quadraticCurveTo(b.x, b.y, m2.x, m2.y);
    ctx.stroke();
  };

  // Draw the last half-segment, from the final midpoint to where the pointer lifted.
  const finish = () => {
    const pts = points.current;
    if (pts.length < 2) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const [b, c2] = pts.slice(-2);
    ctx.beginPath();
    ctx.moveTo((b.x + c2.x) / 2, (b.y + c2.y) / 2);
    ctx.lineTo(c2.x, c2.y);
    ctx.stroke();
  };

  return (
    <canvas
      ref={canvasRef}
      aria-label="Signature drawing area"
      className="h-48 w-full touch-none rounded-(--radius-md) border-2 border-dashed border-(--color-border-strong) bg-white"
      style={{ cursor: "crosshair" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        points.current = [toCanvas(e)];
        stroke();
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return;
        points.current.push(toCanvas(e));
        stroke();
      }}
      onPointerUp={() => {
        if (!drawing.current) return;
        drawing.current = false;
        finish();
        onChange(true);
      }}
      onPointerCancel={() => (drawing.current = false)}
    />
  );
}
