import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

/**
 * Listens for files dropped on the window (with their real paths, via Tauri).
 * Calls `onDrop` with only the PDFs; returns whether files are being dragged over.
 */
export function useFileDrop(onDrop: (pdfPaths: string[], otherCount: number) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const handler = useRef(onDrop);
  handler.current = onDrop;

  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      const { type } = event.payload;
      if (type === "enter" || type === "over") setDragging(true);
      else if (type === "leave") setDragging(false);
      else if (type === "drop") {
        setDragging(false);
        const pdfs = event.payload.paths.filter((p) => p.toLowerCase().endsWith(".pdf"));
        handler.current(pdfs, event.payload.paths.length - pdfs.length);
      }
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  return dragging;
}
