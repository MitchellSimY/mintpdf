import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ask } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import AppLayout from "../../components/AppLayout";
import Icon from "../../components/Icon";
import Modal from "../../components/Modal";
import Spinner from "../../components/Spinner";
import { useToast } from "../../contexts/ToastContext";
import { useWorkspace } from "../../contexts/WorkspaceContext";
import { useFileDrop } from "../../hooks/useFileDrop";
import { baseName, pickFolder, pickPdfs, pickSavePath, saveFilesToFolder } from "../../lib/dialogs";
import { fileName, writeFile } from "../../lib/files";
import { formatPageRange, parsePageRange } from "../../lib/pageRange";
import { buildPdf, buildSinglePagePdfs, PdfError, type PageRef } from "../../lib/pdfOps";
import PageCard, { type PageItem } from "./PageCard";

type Mode = "split" | "merge" | "edit";

const TITLES: Record<Mode, string> = { split: "Split PDF", merge: "Merge PDFs", edit: "Edit pages" };
const HINTS: Record<Mode, string> = {
  split: "Select the pages to keep. Shift-click selects a run of pages. Drag to reorder.",
  merge: "Drag pages into the order you want. Add more PDFs or drop them on the window.",
  edit: "Drag to reorder. Hover a page to rotate, duplicate or delete it.",
};
const FILE_COLORS = ["#53ae71", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#ef4444", "#64748b"];

function errorMessage(e: unknown): string {
  if (e instanceof PdfError) return e.message;
  return `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

export default function PagesScreen() {
  const params = useParams();
  const mode = params.mode as Mode;
  const navigate = useNavigate();
  const toast = useToast();
  const { files, openPaths, removeFile } = useWorkspace();

  const [items, setItems] = useState<PageItem[]>([]);
  const [rangeDraft, setRangeDraft] = useState<string | null>(null); // non-null while the user is typing
  const [busy, setBusy] = useState<string | null>(null);
  const [splitDialog, setSplitDialog] = useState(false);
  const [dirty, setDirty] = useState(false);
  const expandedFiles = useRef(new Set<string>());
  const lastClicked = useRef<string | null>(null);
  const nextKey = useRef(1);

  const fileById = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const colorOf = useMemo(() => new Map(files.map((f, i) => [f.id, FILE_COLORS[i % FILE_COLORS.length]])), [files]);
  const canAddFiles = mode === "merge" || mode === "edit";

  // Keep pages in step with the open files: add pages of newly opened files,
  // drop pages of closed ones, and leave everything else as the user arranged it.
  useEffect(() => {
    setItems((prev) => {
      const open = new Set(files.map((f) => f.id));
      const next = prev.filter((item) => open.has(item.fileId));
      for (const file of files) {
        if (expandedFiles.current.has(file.id)) continue;
        expandedFiles.current.add(file.id);
        for (let i = 0; i < file.pageCount; i++) {
          next.push({
            key: `p${nextKey.current++}`,
            fileId: file.id,
            pageIndex: i,
            rotation: 0,
            selected: mode === "split",
          });
        }
      }
      return next;
    });
  }, [files, mode]);

  const selectedCount = items.filter((i) => i.selected).length;
  const edit = (update: (prev: PageItem[]) => PageItem[]) => {
    setItems(update);
    setDirty(true);
  };

  // --- Selection -----------------------------------------------------------

  const toggle = (key: string, extend: boolean) => {
    setItems((prev) => {
      const at = prev.findIndex((i) => i.key === key);
      const anchor = lastClicked.current ? prev.findIndex((i) => i.key === lastClicked.current) : -1;
      if (extend && anchor !== -1) {
        const [from, to] = anchor < at ? [anchor, at] : [at, anchor];
        return prev.map((item, idx) => (idx >= from && idx <= to ? { ...item, selected: true } : item));
      }
      return prev.map((item) => (item.key === key ? { ...item, selected: !item.selected } : item));
    });
    lastClicked.current = key;
  };

  const selectAll = useCallback((selected: boolean) => setItems((prev) => prev.map((i) => ({ ...i, selected }))), []);

  const applyRange = (text: string) => {
    setRangeDraft(text);
    const chosen = new Set(parsePageRange(text, items.length));
    setItems((prev) => prev.map((item, idx) => ({ ...item, selected: chosen.has(idx + 1) })));
  };

  const rangeText = rangeDraft ?? formatPageRange(items.flatMap((item, idx) => (item.selected ? [idx + 1] : [])));

  // --- Page actions ----------------------------------------------------------

  const rotate = (key: string, delta: number) =>
    edit((prev) => prev.map((i) => (i.key === key ? { ...i, rotation: (i.rotation + delta + 360) % 360 } : i)));

  const duplicate = (key: string) =>
    edit((prev) => {
      const at = prev.findIndex((i) => i.key === key);
      const copy = { ...prev[at], key: `p${nextKey.current++}`, selected: false };
      return [...prev.slice(0, at + 1), copy, ...prev.slice(at + 1)];
    });

  const remove = (key: string) => edit((prev) => prev.filter((i) => i.key !== key));

  const rotateSelected = (delta: number) =>
    edit((prev) => prev.map((i) => (i.selected ? { ...i, rotation: (i.rotation + delta + 360) % 360 } : i)));

  const deleteSelected = useCallback(() => {
    setItems((prev) => prev.filter((i) => !i.selected));
    setDirty(true);
  }, []);

  // Keyboard shortcuts: Ctrl/Cmd+A selects all, Delete removes selected pages.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || busy) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAll(true);
      } else if ((e.key === "Delete" || e.key === "Backspace") && mode !== "split") {
        deleteSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, mode, selectAll, deleteSelected]);

  // --- Drag to reorder ---------------------------------------------------

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Space is for checking pages, so only Enter picks a page up.
      keyboardCodes: { start: ["Enter"], cancel: ["Escape"], end: ["Enter", "Space"] },
    }),
  );

  const positionOf = (key: string | number) => items.findIndex((i) => i.key === key) + 1;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    edit((prev) =>
      arrayMove(
        prev,
        prev.findIndex((i) => i.key === active.id),
        prev.findIndex((i) => i.key === over.id),
      ),
    );
  };

  // --- Adding files --------------------------------------------------------

  const addFiles = async (paths: string[]) => {
    if (paths.length === 0) return;
    setBusy("Opening…");
    const { opened, errors } = await openPaths(paths, "append");
    setBusy(null);
    if (opened.length > 0) setDirty(true);
    errors.forEach((e) => toast.show("error", e));
  };

  const dragging = useFileDrop((pdfs, others) => {
    if (!canAddFiles) {
      toast.show("info", "To split another PDF, go back and open it from the home screen.");
      return;
    }
    if (others > 0 && pdfs.length === 0) toast.show("error", "Only PDF files can be added.");
    void addFiles(pdfs);
  });

  // --- Saving ----------------------------------------------------------------

  const fileIndex = useMemo(() => new Map(files.map((f, i) => [f.id, i])), [files]);
  const sources = useMemo(() => files.map((f) => f.bytes), [files]);
  const toRef = (item: PageItem): PageRef => ({
    source: fileIndex.get(item.fileId)!,
    index: item.pageIndex,
    rotation: item.rotation,
  });
  const firstName = baseName(files[0]?.name ?? "document");

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try {
      await work();
    } catch (e) {
      toast.show("error", errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const saveAsOne = async (pages: PageItem[], suggestedName: string) => {
    const path = await pickSavePath(suggestedName, files[0]?.path);
    if (!path) return;
    await run("Saving…", async () => {
      await writeFile(path, await buildPdf(sources, pages.map(toRef)));
      setDirty(false);
      toast.show("success", `Saved ${fileName(path)}`, {
        label: "Show in folder",
        onClick: () => void revealItemInDir(path),
      });
    });
  };

  const saveSeparately = async (pages: PageItem[]) => {
    const folder = await pickFolder(files[0]?.path);
    if (!folder) return;
    await run(`Saving ${pages.length} files…`, async () => {
      const pdfs = await buildSinglePagePdfs(sources, pages.map(toRef));
      const written = await saveFilesToFolder(
        folder,
        pdfs.map((bytes, i) => ({ name: `${firstName} - page ${pages[i].pageIndex + 1}`, bytes })),
      );
      setDirty(false);
      toast.show("success", `Saved ${written.length} files`, {
        label: "Show in folder",
        onClick: () => void revealItemInDir(written[0]),
      });
    });
  };

  const onPrimary = () => {
    if (mode === "split") setSplitDialog(true);
    else if (mode === "merge") void saveAsOne(items, "Merged");
    else void saveAsOne(items, `${firstName} (edited)`);
  };

  const goBack = async () => {
    if (
      dirty &&
      !(await ask("Your changes haven't been saved. Leave anyway?", { title: "Discard changes?", kind: "warning" }))
    ) {
      return;
    }
    void navigate("/");
  };

  if (!["split", "merge", "edit"].includes(mode) || files.length === 0) return <Navigate to="/" replace />;

  const primaryLabel = mode === "split" ? "Split…" : mode === "merge" ? "Save merged PDF" : "Save PDF";
  const primaryDisabled = !!busy || (mode === "split" ? selectedCount === 0 : items.length === 0);

  return (
    <AppLayout
      title={TITLES[mode]}
      onBack={goBack}
      titleBarActions={
        <button
          className="btn-primary flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm"
          disabled={primaryDisabled}
          onClick={onPrimary}
        >
          <Icon name="save" size={14} />
          {primaryLabel}
        </button>
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-(--color-border) bg-(--color-background-secondary) px-4 py-2.5">
        <button className="btn-ghost rounded-md px-2.5 py-1.5 text-sm" onClick={() => selectAll(true)}>
          Select all
        </button>
        <button className="btn-ghost rounded-md px-2.5 py-1.5 text-sm" onClick={() => selectAll(false)}>
          Select none
        </button>
        <label className="ml-1 flex items-center gap-2 text-sm text-(--color-text-secondary)">
          Pages
          <input
            value={rangeText}
            onChange={(e) => applyRange(e.target.value)}
            onBlur={() => setRangeDraft(null)}
            placeholder="e.g. 1-3, 5, 8"
            aria-label="Select pages by number"
            className="w-44 rounded-md border border-(--color-border) bg-(--color-surface) px-2.5 py-1.5 text-sm text-(--color-text-primary) placeholder:text-(--color-text-tertiary) focus:border-(--color-accent) focus:outline-none"
          />
        </label>

        <div className="mx-1 h-5 w-px bg-(--color-border)" />
        <button
          className="btn-ghost flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm"
          disabled={selectedCount === 0}
          onClick={() => rotateSelected(-90)}
        >
          <Icon name="rotateCcw" size={14} /> Rotate left
        </button>
        <button
          className="btn-ghost flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm"
          disabled={selectedCount === 0}
          onClick={() => rotateSelected(90)}
        >
          <Icon name="rotateCw" size={14} /> Rotate right
        </button>
        {mode !== "split" && (
          <button
            className="btn-ghost flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:text-(--color-error)"
            disabled={selectedCount === 0}
            onClick={deleteSelected}
          >
            <Icon name="trash" size={14} /> Delete
          </button>
        )}

        <div className="flex-1" />
        {canAddFiles && (
          <button
            className="btn-secondary flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
            onClick={async () => addFiles(await pickPdfs(true))}
          >
            <Icon name="plus" size={14} /> Add PDFs
          </button>
        )}
      </div>

      {/* Files in this job (several files only) */}
      {files.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-(--color-border) px-4 py-2.5">
          {files.map((f) => (
            <span
              key={f.id}
              className="flex items-center gap-2 rounded-full border border-(--color-border) bg-(--color-surface) py-1 pr-1 pl-3 text-sm"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf.get(f.id) }} />
              <span className="max-w-56 truncate">{f.name}</span>
              <span className="text-(--color-text-tertiary)">{f.pageCount}p</span>
              <button
                aria-label={`Remove ${f.name}`}
                className="btn-ghost rounded-full p-1"
                onClick={() => {
                  removeFile(f.id);
                  setDirty(true);
                }}
              >
                <Icon name="close" size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Page grid */}
      <div className={`scroll-container relative flex-1 overflow-y-auto ${dragging && canAddFiles ? "drag-over" : ""}`}>
        {items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="text-heading">No pages left</p>
            <p className="text-caption text-(--color-text-secondary)">
              {canAddFiles ? "Add a PDF to continue, or go back." : "Go back and open the file again."}
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
            accessibility={{
              announcements: {
                onDragStart: ({ active }) => `Picked up page ${positionOf(active.id)}.`,
                onDragOver: ({ over }) => (over ? `Moved to position ${positionOf(over.id)}.` : undefined),
                onDragEnd: ({ over }) => (over ? `Dropped at position ${positionOf(over.id)}.` : "Dropped."),
                onDragCancel: () => "Move cancelled.",
              },
              screenReaderInstructions: {
                draggable:
                  "Press Space to check or uncheck this page. Press Enter to pick it up, use the arrow keys to move it, then press Enter to drop it or Escape to cancel.",
              },
            }}
          >
            <SortableContext items={items.map((i) => i.key)} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-5 gap-y-6 p-6">
                {items.map((item, idx) => (
                  <PageCard
                    key={item.key}
                    item={item}
                    file={fileById.get(item.fileId)!}
                    position={idx + 1}
                    fileColor={files.length > 1 ? colorOf.get(item.fileId) : undefined}
                    onToggle={toggle}
                    onRotate={rotate}
                    onDuplicate={duplicate}
                    onDelete={remove}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Status bar */}
      <div className="text-caption flex items-center justify-between gap-4 border-t border-(--color-border) bg-(--color-background-secondary) px-4 py-2 text-(--color-text-secondary)">
        <span className="truncate">{HINTS[mode]}</span>
        <span className="shrink-0">
          {items.length} {items.length === 1 ? "page" : "pages"} · {selectedCount} selected
        </span>
      </div>

      <SplitDialog
        open={splitDialog}
        count={selectedCount}
        onClose={() => setSplitDialog(false)}
        onConfirm={(how) => {
          setSplitDialog(false);
          const chosen = items.filter((i) => i.selected);
          if (how === "separate") void saveSeparately(chosen);
          else void saveAsOne(chosen, `${firstName} (pages ${formatPageRange(chosen.map((c) => c.pageIndex + 1))})`);
        }}
      />

      {busy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 animate-fade-in">
          <div className="surface-elevated rounded-(--radius-lg) px-6 py-4">
            <Spinner label={busy} />
          </div>
        </div>
      )}
    </AppLayout>
  );
}

function SplitDialog({
  open,
  count,
  onClose,
  onConfirm,
}: {
  open: boolean;
  count: number;
  onClose: () => void;
  onConfirm: (how: "combined" | "separate") => void;
}) {
  const [how, setHow] = useState<"combined" | "separate">("combined");
  const options = [
    {
      value: "combined" as const,
      title: "One PDF",
      detail: `Save the ${count} selected ${count === 1 ? "page" : "pages"} together in a new PDF.`,
    },
    {
      value: "separate" as const,
      title: "One PDF per page",
      detail: `Save ${count} separate ${count === 1 ? "file" : "files"} into a folder you choose.`,
    },
  ];

  return (
    <Modal
      open={open}
      title="Split PDF"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary rounded-md px-4 py-1.5 text-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary rounded-md px-4 py-1.5 text-sm" onClick={() => onConfirm(how)}>
            {how === "combined" ? "Save…" : "Choose folder…"}
          </button>
        </>
      }
    >
      <div role="radiogroup" aria-label="How to save" className="flex flex-col gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={how === o.value}
            aria-label={o.title}
            aria-describedby={`split-${o.value}`}
            onClick={() => setHow(o.value)}
            className={`flex items-start gap-3 rounded-(--radius-md) border-2 px-4 py-3 text-left transition-colors ${
              how === o.value
                ? "border-(--color-accent) bg-(--color-accent-soft)"
                : "border-(--color-border) hover:border-(--color-border-strong)"
            }`}
          >
            <span
              className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${
                how === o.value
                  ? "border-(--color-accent) bg-(--color-accent) shadow-[inset_0_0_0_2px_var(--color-surface)]"
                  : "border-(--color-border-strong)"
              }`}
            />
            <span>
              <span className="text-body block font-medium">{o.title}</span>
              <span id={`split-${o.value}`} className="text-caption text-(--color-text-secondary)">
                {o.detail}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
