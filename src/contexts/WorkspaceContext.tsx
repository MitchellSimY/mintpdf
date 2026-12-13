import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { fileName, readFile } from "../lib/files";
import { looksLikePdf } from "../lib/pdf";
import { forgetThumbnails, openPdf } from "../lib/pdfjs";
import { PdfError } from "../lib/pdfOps";

/** A PDF opened in this session. Bytes stay in memory; the original file is never modified. */
export interface PdfFile {
  id: string;
  path: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  doc: PDFDocumentProxy;
  task: PDFDocumentLoadingTask;
}

export interface OpenResult {
  opened: PdfFile[];
  errors: string[];
}

interface WorkspaceValue {
  files: PdfFile[];
  /** Opens PDFs. `replace` closes what's open first; `append` adds to it. */
  openPaths: (paths: string[], how: "replace" | "append") => Promise<OpenResult>;
  removeFile: (id: string) => void;
  reorderFiles: (ids: string[]) => void;
  closeAll: () => void;
}

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);
let nextId = 1;

function dispose(file: PdfFile) {
  forgetThumbnails(file.id);
  void file.task.destroy();
}

async function loadFile(path: string): Promise<PdfFile> {
  const name = fileName(path);
  let bytes: Uint8Array;
  try {
    bytes = await readFile(path);
  } catch {
    throw new PdfError(`${name} couldn't be read.`);
  }
  if (!looksLikePdf(bytes)) throw new PdfError(`${name} isn't a PDF.`);
  try {
    const { doc, task } = await openPdf(bytes);
    return { id: `f${nextId++}`, path, name, bytes, pageCount: doc.numPages, doc, task };
  } catch (e) {
    throw new PdfError(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<PdfFile[]>([]);
  const filesRef = useRef(files);
  filesRef.current = files;

  const openPaths = useCallback(async (paths: string[], how: "replace" | "append"): Promise<OpenResult> => {
    const results = await Promise.allSettled(paths.map(loadFile));
    const opened = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const errors = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : [],
    );

    if (how === "replace") {
      if (opened.length > 0) {
        filesRef.current.forEach(dispose);
        setFiles(opened);
      }
    } else {
      setFiles((prev) => [...prev, ...opened]);
    }
    return { opened, errors };
  }, []);

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const file = prev.find((f) => f.id === id);
      if (file) dispose(file);
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const reorderFiles = useCallback((ids: string[]) => {
    setFiles((prev) => ids.map((id) => prev.find((f) => f.id === id)).filter((f): f is PdfFile => !!f));
  }, []);

  const closeAll = useCallback(() => {
    filesRef.current.forEach(dispose);
    setFiles([]);
  }, []);

  return (
    <WorkspaceContext.Provider value={{ files, openPaths, removeFile, reorderFiles, closeAll }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
