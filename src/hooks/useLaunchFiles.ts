import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "../contexts/ToastContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { fileName } from "../lib/files";

/**
 * Opens PDFs given to MintPDF from outside: at launch ("Open with MintPDF",
 * double-click) and later (a second double-click, macOS Finder/Dock).
 * One file opens in the viewer; several go to Merge. While a tool screen is
 * open, files are offered instead of replacing unsaved work.
 */
export function useLaunchFiles() {
  const { openPaths } = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const started = useRef(false);
  const busyScreen = useRef(false);
  busyScreen.current = /^\/(pages|sign)/.test(location.pathname);

  const open = useCallback(
    async (paths: string[]) => {
      const { opened, errors } = await openPaths(paths, "replace");
      errors.forEach((e) => toast.show("error", e));
      if (opened.length > 0) void navigate(opened.length > 1 ? "/pages/merge" : "/view");
    },
    [openPaths, navigate, toast],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void invoke<string[]>("launch_files").then((paths) => {
      if (paths.length) void open(paths);
    });
  }, [open]);

  useEffect(() => {
    const unlisten = listen<string[]>("open-files", ({ payload }) => {
      if (!payload.length) return;
      if (!busyScreen.current) {
        void open(payload);
        return;
      }
      const label = payload.length === 1 ? fileName(payload[0]) : `${payload.length} PDFs`;
      toast.show("info", `${label} is ready to open. Opening it will leave the current screen.`, {
        label: "Open",
        onClick: () => void open(payload),
      });
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, [open, toast]);
}
