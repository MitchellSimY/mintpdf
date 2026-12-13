import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import logo from "../assets/logo.svg";
import Icon from "./Icon";

interface TitleBarProps {
  title?: string;
  onBack?: () => void;
  actions?: ReactNode;
  hideSettings?: boolean;
}

export default function TitleBar({ title = "MintPDF", onBack, actions, hideSettings }: TitleBarProps) {
  const navigate = useNavigate();

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-(--color-border) bg-(--color-background) px-4">
      {onBack && (
        <button
          onClick={onBack}
          aria-label="Back"
          className="btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
        >
          <Icon name="back" size={14} />
        </button>
      )}

      <button onClick={() => navigate("/")} className="flex items-center gap-2 rounded-md" aria-label="MintPDF home">
        <img src={logo} alt="" className="h-6 w-6 object-contain" />
        <span className="text-heading font-serif leading-none">{title}</span>
      </button>

      <div className="flex-1" />

      <div className="flex items-center gap-2">
        {actions}
        {!hideSettings && (
          <button
            className="btn-ghost flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
            onClick={() => navigate("/settings")}
          >
            <Icon name="settings" size={14} />
            Settings
          </button>
        )}
      </div>
    </header>
  );
}
