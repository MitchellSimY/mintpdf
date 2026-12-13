import { forwardRef, useEffect, useRef, useState } from "react";
import { TextLayer } from "pdfjs-dist";
import type { PdfFile } from "../../contexts/WorkspaceContext";
import { renderToCanvas } from "../../lib/pdfjs";

interface ViewerPageProps {
  file: PdfFile;
  pageIndex: number;
  /** Displayed size in PDF points (page rotation applied). */
  size: { width: number; height: number };
  /** CSS pixels per PDF point. */
  scale: number;
  root: HTMLElement | null;
}

/**
 * One page in the viewer. Renders its canvas and selectable text only while near
 * the visible area, and frees them again when scrolled far away.
 */
const ViewerPage = forwardRef<HTMLDivElement, ViewerPageProps>(function ViewerPage(
  { file, pageIndex, size, scale, root },
  ref,
) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textHost = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el || !root) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root,
      rootMargin: "1200px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const visible = canvas.current!;
    const host = textHost.current!;
    if (!near) {
      visible.width = 0; // free the bitmap
      host.replaceChildren();
      return;
    }

    const abort = new AbortController();
    let textLayer: TextLayer | null = null;
    // Wait briefly so rapid zooming doesn't start a render per step.
    const timer = setTimeout(async () => {
      try {
        const page = await file.doc.getPage(pageIndex + 1);
        const offscreen = document.createElement("canvas");
        const { viewport } = await renderToCanvas(page, offscreen, size.width * scale, abort.signal);
        if (abort.signal.aborted) return;
        visible.width = offscreen.width;
        visible.height = offscreen.height;
        visible.getContext("2d")!.drawImage(offscreen, 0, 0);

        const layer = document.createElement("div");
        layer.className = "textLayer";
        textLayer = new TextLayer({
          textContentSource: page.streamTextContent({ includeMarkedContent: true, disableNormalization: true }),
          container: layer,
          viewport,
        });
        await textLayer.render();
        if (abort.signal.aborted) return;
        const end = document.createElement("div");
        end.className = "endOfContent";
        layer.append(end);
        host.replaceChildren(layer);
      } catch {
        // Cancelled renders throw; a page that fails to draw just stays blank.
      }
    }, 120);

    return () => {
      abort.abort();
      clearTimeout(timer);
      textLayer?.cancel();
    };
  }, [near, file, pageIndex, scale, size.width]);

  return (
    <div
      ref={(el) => {
        holder.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      data-page={pageIndex + 1}
      className="pdf-page relative mx-auto bg-white shadow-(--shadow-md)"
      style={
        {
          width: size.width * scale,
          height: size.height * scale,
          "--total-scale-factor": scale,
        } as React.CSSProperties
      }
      onPointerDown={(e) =>
        (e.currentTarget.querySelector(".textLayer") as HTMLElement | null)?.classList.add("selecting")
      }
      onPointerUp={(e) =>
        (e.currentTarget.querySelector(".textLayer") as HTMLElement | null)?.classList.remove("selecting")
      }
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div ref={textHost} className="absolute inset-0" />
    </div>
  );
});

export default ViewerPage;
