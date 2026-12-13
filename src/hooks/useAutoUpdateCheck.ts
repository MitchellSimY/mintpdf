import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../contexts/ToastContext";
import { checkForUpdate, dueForAutoCheck } from "../lib/updates";

/** Checks for an update at most once a day (if enabled in Settings) and offers it. */
export function useAutoUpdateCheck() {
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (import.meta.env.DEV || !dueForAutoCheck()) return;
    const timer = setTimeout(() => {
      checkForUpdate()
        .then((update) => {
          if (update) {
            toast.show("info", `MintPDF ${update.version} is available.`, {
              label: "See update",
              onClick: () => void navigate("/settings"),
            });
          }
        })
        .catch(() => {
          // Offline or GitHub unreachable: try again another day, quietly.
        });
    }, 5000);
    return () => clearTimeout(timer);
  }, [toast, navigate]);
}
