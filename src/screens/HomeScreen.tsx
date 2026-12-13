import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import AiWarning from "../components/AiWarning";
import Icon, { type IconName } from "../components/Icon";
import Spinner from "../components/Spinner";
import { useToast } from "../contexts/ToastContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useFileDrop } from "../hooks/useFileDrop";
import { pickPdfs } from "../lib/dialogs";

interface Tool {
  id: string;
  icon: IconName;
  title: string;
  description: string;
  /** Where to go after choosing files; undefined = not available yet. */
  route?: string;
  multiple?: boolean;
}

const TOOLS: Tool[] = [
  {
    id: "split",
    icon: "split",
    title: "Split",
    description: "Pull out pages or ranges into new PDFs.",
    route: "/pages/split",
  },
  {
    id: "merge",
    icon: "merge",
    title: "Merge",
    description: "Combine several PDFs into one.",
    route: "/pages/merge",
    multiple: true,
  },
  {
    id: "pages",
    icon: "pages",
    title: "Edit pages",
    description: "Reorder, rotate and delete pages.",
    route: "/pages/edit",
  },
  { id: "sign", icon: "sign", title: "Sign", description: "Draw or type a signature and place it.", route: "/sign" },
  {
    id: "ask",
    icon: "sparkle",
    title: "Ask this PDF",
    description: "Summarize and ask questions with on-device AI.",
    route: "/view?ask=1",
  },
];

export default function HomeScreen() {
  const navigate = useNavigate();
  const toast = useToast();
  const { openPaths } = useWorkspace();
  const [opening, setOpening] = useState(false);

  async function open(paths: string[], route: string) {
    if (paths.length === 0) return;
    setOpening(true);
    try {
      const { opened, errors } = await openPaths(paths, "replace");
      errors.forEach((e) => toast.show("error", e));
      if (opened.length > 0) navigate(route);
    } finally {
      setOpening(false);
    }
  }

  const dragging = useFileDrop((pdfs, others) => {
    if (pdfs.length === 0) {
      if (others > 0) toast.show("error", "Only PDF files can be opened.");
      return;
    }
    // One PDF opens in the viewer; several go straight to Merge.
    void open(pdfs, pdfs.length > 1 ? "/pages/merge" : "/view");
  });

  return (
    <AppLayout>
      <div className="scroll-container flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-8 px-8 py-10 animate-fade-in">
          <section>
            <h1 className="text-title">What would you like to do?</h1>
            <p className="text-body mt-1 text-(--color-text-secondary)">
              Everything happens on your computer. Your files are never uploaded.
            </p>
          </section>

          <button
            onClick={async () => open(await pickPdfs(false), "/view")}
            disabled={opening}
            className={`flex flex-col items-center justify-center gap-3 rounded-(--radius-xl) border-2 border-dashed border-(--color-border-strong) px-6 py-12 transition-all hover:border-(--color-accent) hover:bg-(--color-accent-soft) ${
              dragging ? "drag-over" : ""
            }`}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-(--color-accent-soft) text-(--color-accent)">
              {opening ? <Spinner size={22} /> : <Icon name="upload" size={22} />}
            </span>
            <span className="text-heading">{opening ? "Opening…" : "Open a PDF"}</span>
            <span className="text-caption text-(--color-text-secondary)">
              Click to browse, or drop files here. Drop several to merge them.
            </span>
          </button>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map((tool) => {
              const available = !!tool.route;
              return (
                <button
                  key={tool.id}
                  disabled={!available || opening}
                  onClick={async () => tool.route && open(await pickPdfs(!!tool.multiple), tool.route)}
                  className={`flex flex-col gap-2 rounded-(--radius-lg) p-5 text-left ${
                    available ? "surface-interactive" : "surface-elevated cursor-default opacity-70"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-(--radius-md) bg-(--color-accent-soft) text-(--color-accent)">
                      <Icon name={tool.icon} size={18} />
                    </span>
                    {!available && (
                      <span className="text-footnote rounded-full bg-(--color-background-tertiary) px-2 py-0.5 text-(--color-text-secondary)">
                        Coming soon
                      </span>
                    )}
                  </div>
                  <h2 className="text-heading">{tool.title}</h2>
                  <p className="text-caption text-(--color-text-secondary)">{tool.description}</p>
                  {tool.id === "ask" && <AiWarning />}
                </button>
              );
            })}
          </section>
        </div>
      </div>
    </AppLayout>
  );
}
