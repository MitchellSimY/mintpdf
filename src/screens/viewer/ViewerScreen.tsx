import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import Icon, { type IconName } from "../../components/Icon";
import Spinner, { CenteredState } from "../../components/Spinner";
import { useWorkspace } from "../../contexts/WorkspaceContext";
import AskPanel from "./AskPanel";
import ViewerPage from "./ViewerPage";

/** pdf.js convention: 100% zoom shows 1 PDF point as 96/72 CSS pixels. */
const ACTUAL_SIZE = 96 / 72;
const MIN_SCALE = 0.25;
const MAX_SCALE = 6;
const PAGE_GAP = 16;

export default function ViewerScreen() {
  const { files } = useWorkspace();
  const file = files[0];
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [askOpen, setAskOpen] = useState(params.get("ask") === "1");

  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [sizes, setSizes] = useState<{ width: number; height: number }[] | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [current, setCurrent] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const pageEls = useRef<(HTMLDivElement | null)[]>([]);

  // Page sizes up front, so the scrollbar is right before anything renders.
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    void Promise.all(
      Array.from({ length: file.pageCount }, (_, i) =>
        file.doc.getPage(i + 1).then((p) => {
          const vp = p.getViewport({ scale: 1 });
          return { width: vp.width, height: vp.height };
        }),
      ),
    ).then((s) => !cancelled && setSizes(s));
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    if (!scroller) return;
    const observer = new ResizeObserver(() => setAvailableWidth(scroller.clientWidth - 48));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scroller]);

  const widest = sizes ? Math.max(...sizes.map((s) => s.width)) : 612;
  const fitScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(availableWidth, 1000) / widest));
  const scale = zoom === "fit" ? fitScale : zoom;

  const zoomTo = useCallback((next: number | "fit") => {
    setZoom(next === "fit" ? "fit" : Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)));
  }, []);

  // Keep the same spot in view while zooming.
  const anchor = useRef<number | null>(null);
  const previousScale = useRef(scale);
  if (previousScale.current !== scale && scroller && anchor.current === null) {
    anchor.current = scroller.scrollTop / Math.max(1, scroller.scrollHeight);
  }
  useLayoutEffect(() => {
    if (scroller && anchor.current !== null) {
      scroller.scrollTop = anchor.current * scroller.scrollHeight;
      anchor.current = null;
    }
    previousScale.current = scale;
  }, [scale, scroller]);

  // Ctrl/Cmd + wheel and keyboard zoom.
  useEffect(() => {
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key === "=" || e.key === "+") zoomTo(scale * 1.25);
      else if (e.key === "-") zoomTo(scale / 1.25);
      else if (e.key === "0") zoomTo("fit");
      else return;
      e.preventDefault();
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      scroller.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [scroller, scale, zoomTo]);

  // Which page is in view: the last one whose top is above a third of the way down.
  const onScroll = () => {
    if (!scroller) return;
    const line = scroller.scrollTop + scroller.clientHeight / 3;
    let page = 1;
    pageEls.current.forEach((el, i) => {
      if (el && el.offsetTop <= line) page = i + 1;
    });
    if (page !== current) {
      setCurrent(page);
      setPageInput(String(page));
    }
  };

  const goToPage = (n: number) => {
    const target = Math.min(file.pageCount, Math.max(1, n));
    const el = pageEls.current[target - 1];
    if (el && scroller) scroller.scrollTop = el.offsetTop - PAGE_GAP;
    setCurrent(target);
    setPageInput(String(target));
  };

  if (!file) return <Navigate to="/" replace />;

  const tools: { label: string; icon: IconName; to: string }[] = [
    { label: "Split", icon: "split", to: "/pages/split" },
    { label: "Edit pages", icon: "pages", to: "/pages/edit" },
    { label: "Sign", icon: "sign", to: "/sign" },
  ];

  return (
    <AppLayout
      title={file.name}
      onBack={() => navigate("/")}
      titleBarActions={
        <>
          {tools.map((t) => (
            <button
              key={t.to}
              className="btn-secondary flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
              onClick={() => navigate(t.to)}
            >
              <Icon name={t.icon} size={14} />
              {t.label}
            </button>
          ))}
          <button
            aria-pressed={askOpen}
            className={`${askOpen ? "btn-primary" : "btn-secondary"} flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm`}
            onClick={() => setAskOpen((o) => !o)}
          >
            <Icon name="sparkle" size={14} />
            Ask
          </button>
        </>
      }
    >
      <div className="flex flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-center gap-2 border-b border-(--color-border) bg-(--color-background-secondary) px-4 py-1.5">
            <form
              className="text-caption flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                goToPage(Number(pageInput) || current);
              }}
            >
              Page
              <input
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
                onBlur={() => setPageInput(String(current))}
                aria-label="Page number"
                className="w-12 rounded border border-(--color-border) bg-(--color-surface) px-1.5 py-0.5 text-center text-(--color-text-primary) focus:border-(--color-accent) focus:outline-none"
              />
              of {file.pageCount}
            </form>
            <div className="mx-2 h-5 w-px bg-(--color-border)" />
            <button aria-label="Zoom out" className="btn-ghost rounded-md p-1.5" onClick={() => zoomTo(scale / 1.25)}>
              <Icon name="minus" size={14} />
            </button>
            <span className="text-caption w-12 text-center tabular-nums">
              {Math.round((scale / ACTUAL_SIZE) * 100)}%
            </span>
            <button aria-label="Zoom in" className="btn-ghost rounded-md p-1.5" onClick={() => zoomTo(scale * 1.25)}>
              <Icon name="plus" size={14} />
            </button>
            <button
              className={`btn-ghost flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${zoom === "fit" ? "text-(--color-text-accent)" : ""}`}
              onClick={() => zoomTo("fit")}
            >
              <Icon name="fit" size={13} /> Fit width
            </button>
          </div>

          <div
            ref={setScroller}
            onScroll={onScroll}
            // `relative` makes page offsetTop values relative to this scroller.
            className="scroll-container relative flex-1 overflow-auto bg-(--color-background-tertiary)"
          >
            {!sizes || !availableWidth ? (
              <CenteredState title="Opening…">
                <Spinner size={24} />
              </CenteredState>
            ) : (
              <div className="flex w-max min-w-full flex-col items-center px-6 py-4" style={{ gap: PAGE_GAP }}>
                {sizes.map((size, i) => (
                  <ViewerPage
                    key={i}
                    ref={(el) => {
                      pageEls.current[i] = el;
                    }}
                    file={file}
                    pageIndex={i}
                    size={size}
                    scale={scale}
                    root={scroller}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        {askOpen && <AskPanel file={file} onGoToPage={goToPage} onClose={() => setAskOpen(false)} />}
      </div>
    </AppLayout>
  );
}
