import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ask } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import AppLayout from "../../components/AppLayout";
import Icon from "../../components/Icon";
import PageImage from "../../components/PageImage";
import Spinner from "../../components/Spinner";
import { useToast } from "../../contexts/ToastContext";
import { useWorkspace, type PdfFile } from "../../contexts/WorkspaceContext";
import { baseName, pickSavePath } from "../../lib/dialogs";
import { fileName, writeFile } from "../../lib/files";
import { renderToCanvas } from "../../lib/pdfjs";
import { PdfError, signPdf, type DisplayRect, type SignaturePlacement } from "../../lib/pdfOps";
import type { SavedSignature } from "../../lib/signature";
import PlacementBox from "./PlacementBox";
import SignatureDialog from "./SignatureDialog";

interface Placement extends SignaturePlacement {
  image: SavedSignature;
}

let nextPlacementId = 1;

export default function SignScreen() {
  const { files } = useWorkspace();
  const file = files[0];
  const navigate = useNavigate();
  const toast = useToast();

  const [pageIndex, setPageIndex] = useState(0);
  const [library, setLibrary] = useState<SavedSignature[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pageAspect, setPageAspect] = useState(1); // displayed width / height of the current page
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  if (!file) return <Navigate to="/" replace />;

  const onPage = placements.filter((p) => p.pageIndex === pageIndex);

  const place = (signature: SavedSignature) => {
    // 30% of the page wide, proportional height, centred low on the page; staggered if repeated.
    let width = 0.3;
    let height = (width * pageAspect) / signature.aspect;
    if (height > 0.4) {
      height = 0.4;
      width = (height * signature.aspect) / pageAspect;
    }
    const offset = (onPage.length % 6) * 0.03;
    const rect: DisplayRect = {
      x: Math.min((1 - width) / 2 + offset, 1 - width),
      y: Math.min(0.7 + offset, 1 - height),
      width,
      height,
    };
    const id = `place${nextPlacementId++}`;
    setPlacements((prev) => [...prev, { id, pageIndex, rect, image: signature }]);
    setSelectedId(id);
    setDirty(true);
  };

  const updateRect = (id: string, rect: DisplayRect) => {
    setPlacements((prev) => prev.map((p) => (p.id === id ? { ...p, rect } : p)));
    setDirty(true);
  };

  const removePlacement = (id: string) => {
    setPlacements((prev) => prev.filter((p) => p.id !== id));
    setSelectedId(null);
    setDirty(true);
  };

  const save = async () => {
    const path = await pickSavePath(`${baseName(file.name)} (signed)`, file.path);
    if (!path) return;
    setBusy(true);
    try {
      await writeFile(path, await signPdf(file.bytes, placements));
      setDirty(false);
      toast.show("success", `Saved ${fileName(path)}`, {
        label: "Show in folder",
        onClick: () => void revealItemInDir(path),
      });
    } catch (e) {
      toast.show("error", e instanceof PdfError ? e.message : `Couldn't save: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  const goBack = async () => {
    if (
      dirty &&
      !(await ask("Your signatures haven't been saved. Leave anyway?", { title: "Discard changes?", kind: "warning" }))
    ) {
      return;
    }
    void navigate("/");
  };

  const countOn = (index: number) => placements.filter((p) => p.pageIndex === index).length;

  return (
    <AppLayout
      title="Sign PDF"
      onBack={goBack}
      titleBarActions={
        <button
          className="btn-primary flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm"
          disabled={placements.length === 0 || busy}
          onClick={save}
        >
          {busy ? <Spinner size={14} /> : <Icon name="save" size={14} />}
          Save signed PDF
        </button>
      }
      sidebar={
        <div className="scroll-container flex flex-1 flex-col gap-3 overflow-y-auto p-3">
          <p className="text-caption truncate px-1 font-medium text-(--color-text-secondary)" title={file.name}>
            {file.name}
          </p>
          {Array.from({ length: file.pageCount }, (_, i) => (
            <button
              key={i}
              onClick={() => setPageIndex(i)}
              aria-current={i === pageIndex ? "page" : undefined}
              className={`relative rounded-(--radius-md) border-2 p-1 text-left transition-colors ${
                i === pageIndex ? "border-(--color-accent)" : "border-transparent hover:border-(--color-border-strong)"
              }`}
            >
              <PageImage file={file} pageIndex={i} width={200} className="rounded-sm" />
              <span className="text-footnote mt-1 block text-center text-(--color-text-secondary)">Page {i + 1}</span>
              {countOn(i) > 0 && (
                <span className="text-footnote absolute top-2 right-2 rounded-full bg-(--color-accent) px-1.5 font-semibold text-(--color-accent-foreground)">
                  {countOn(i)}
                </span>
              )}
            </button>
          ))}
        </div>
      }
    >
      <div className="flex flex-1 overflow-hidden">
        {/* Current page */}
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-center gap-3 border-b border-(--color-border) bg-(--color-background-secondary) px-4 py-2">
            <button
              aria-label="Previous page"
              className="btn-ghost rounded-md p-1.5"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((i) => i - 1)}
            >
              <Icon name="back" size={14} />
            </button>
            <span className="text-caption">
              Page {pageIndex + 1} of {file.pageCount}
            </span>
            <button
              aria-label="Next page"
              className="btn-ghost rounded-md p-1.5"
              disabled={pageIndex === file.pageCount - 1}
              onClick={() => setPageIndex((i) => i + 1)}
            >
              <Icon name="back" size={14} className="rotate-180" />
            </button>
          </div>
          <div
            className="scroll-container flex-1 overflow-auto bg-(--color-background-tertiary) p-8"
            onPointerDown={() => setSelectedId(null)}
          >
            <SignablePage file={file} pageIndex={pageIndex} onAspect={setPageAspect}>
              {onPage.map((p) => (
                <PlacementBox
                  key={p.id}
                  rect={p.rect}
                  imageUrl={p.image.dataUrl}
                  aspect={p.image.aspect}
                  selected={selectedId === p.id}
                  onSelect={() => setSelectedId(p.id)}
                  onChange={(rect) => updateRect(p.id, rect)}
                  onDelete={() => removePlacement(p.id)}
                />
              ))}
            </SignablePage>
          </div>
        </div>

        {/* Signature library */}
        <aside className="flex w-60 flex-col gap-3 border-l border-(--color-border) bg-(--color-background-secondary) p-4">
          <h2 className="text-caption font-semibold tracking-wide text-(--color-text-secondary) uppercase">
            Signatures
          </h2>
          <button
            className="btn-primary flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm"
            onClick={() => setDialogOpen(true)}
          >
            <Icon name="plus" size={14} /> New signature
          </button>
          {library.length === 0 ? (
            <p className="text-caption text-(--color-text-secondary)">
              Create a signature, then click it to place it on the current page.
            </p>
          ) : (
            <div className="scroll-container flex flex-col gap-2 overflow-y-auto">
              {library.map((s) => (
                <div key={s.id} className="group relative">
                  <button
                    onClick={() => place(s)}
                    title="Place on this page"
                    className="flex h-16 w-full items-center justify-center rounded-(--radius-md) border border-(--color-border) bg-white p-2 hover:border-(--color-accent)"
                  >
                    <img src={s.dataUrl} alt="Your signature" className="max-h-full max-w-full" />
                  </button>
                  <button
                    aria-label="Remove from list"
                    onClick={() => setLibrary((prev) => prev.filter((x) => x.id !== s.id))}
                    className="btn-ghost absolute top-1 right-1 rounded p-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100"
                  >
                    <Icon name="close" size={11} />
                  </button>
                </div>
              ))}
              <p className="text-footnote text-(--color-text-tertiary)">
                Click a signature to place it on page {pageIndex + 1}.
              </p>
            </div>
          )}
        </aside>
      </div>

      <SignatureDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreate={(s) => {
          setLibrary((prev) => [s, ...prev]);
          place(s);
        }}
      />
    </AppLayout>
  );
}

/** Renders one page to fit the available width (max 900px), with an overlay for signatures. */
function SignablePage({
  file,
  pageIndex,
  onAspect,
  children,
}: {
  file: PdfFile;
  pageIndex: number;
  onAspect: (aspect: number) => void;
  children: React.ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  // Track the space available for the page.
  useEffect(() => {
    const el = outer.current!.parentElement!;
    const observer = new ResizeObserver(() => setWidth(Math.min(900, Math.max(240, el.clientWidth - 64))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    const abort = new AbortController();
    setFailed(false);
    void (async () => {
      try {
        const page = await file.doc.getPage(pageIndex + 1);
        // Render off-screen, then copy: pdf.js can't reuse a canvas while a cancelled render winds down.
        const offscreen = document.createElement("canvas");
        const { viewport } = await renderToCanvas(page, offscreen, width, abort.signal);
        if (abort.signal.aborted) return;
        const visible = canvas.current!;
        visible.width = offscreen.width;
        visible.height = offscreen.height;
        visible.getContext("2d")!.drawImage(offscreen, 0, 0);
        setSize({ w: viewport.width, h: viewport.height });
        onAspect(viewport.width / viewport.height);
      } catch (e) {
        if (!abort.signal.aborted && !(e instanceof Error && e.name === "RenderingCancelledException")) setFailed(true);
      }
    })();
    return () => abort.abort();
  }, [file, pageIndex, width, onAspect]);

  return (
    <div ref={outer} className="mx-auto" style={{ width: size?.w ?? width }}>
      {failed && <p className="text-caption text-(--color-error)">This page couldn't be displayed.</p>}
      <div
        className="relative bg-white shadow-(--shadow-lg)"
        style={size ? { width: size.w, height: size.h } : { width, aspectRatio: "210 / 297" }}
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        {size && children}
      </div>
    </div>
  );
}
