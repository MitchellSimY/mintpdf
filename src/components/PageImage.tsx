import { useEffect, useRef, useState } from "react";
import type { PdfFile } from "../contexts/WorkspaceContext";
import { thumbnailUrl } from "../lib/pdfjs";

interface PageImageProps {
  file: PdfFile;
  pageIndex: number;
  /** Rendering width in CSS pixels. */
  width: number;
  /** Extra rotation applied on screen (degrees, multiple of 90). */
  rotation?: number;
  className?: string;
}

/**
 * A page thumbnail that renders only once it scrolls near the viewport.
 * The box keeps the page's real proportions (rotation included) while loading.
 */
export default function PageImage({ file, pageIndex, width, rotation = 0, className = "" }: PageImageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [aspect, setAspect] = useState<number | null>(null); // width / height, page's own rotation applied

  useEffect(() => {
    let cancelled = false;
    void file.doc.getPage(pageIndex + 1).then((page) => {
      const vp = page.getViewport({ scale: 1 });
      if (!cancelled) setAspect(vp.width / vp.height);
    });
    return () => {
      cancelled = true;
    };
  }, [file, pageIndex]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    thumbnailUrl(file.id, file.doc, pageIndex, width).then(
      (u) => !cancelled && setUrl(u),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [visible, file, pageIndex, width]);

  const quarter = rotation % 180 !== 0;
  const base = aspect ?? 210 / 297;
  const shownAspect = quarter ? 1 / base : base;
  // Turned sideways, the image's width must equal the box's height (= box width × base aspect).
  const imgStyle = quarter
    ? { width: `${base * 100}%`, maxWidth: "none", transform: `rotate(${rotation}deg)` }
    : { width: "100%", transform: rotation ? `rotate(${rotation}deg)` : undefined };

  return (
    <div
      ref={ref}
      className={`relative flex items-center justify-center overflow-hidden bg-white ${className}`}
      style={{ aspectRatio: `${shownAspect}` }}
    >
      {url ? (
        <img
          src={url}
          alt={`Page ${pageIndex + 1}`}
          draggable={false}
          className="block transition-transform duration-200"
          style={imgStyle}
        />
      ) : (
        <div className="h-full w-full animate-pulse bg-(--color-background-tertiary)" />
      )}
    </div>
  );
}
