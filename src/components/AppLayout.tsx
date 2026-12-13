import type { ReactNode } from "react";
import TitleBar from "./TitleBar";

interface AppLayoutProps {
  children: ReactNode;
  title?: string;
  onBack?: () => void;
  titleBarActions?: ReactNode;
  hideSettings?: boolean;
  sidebar?: ReactNode;
}

export default function AppLayout({ children, title, onBack, titleBarActions, hideSettings, sidebar }: AppLayoutProps) {
  return (
    <div className="flex h-screen flex-col bg-(--color-background) text-(--color-text-primary)">
      <TitleBar title={title} onBack={onBack} actions={titleBarActions} hideSettings={hideSettings} />
      <div className="flex flex-1 overflow-hidden">
        {sidebar && (
          <aside className="flex w-64 flex-col border-r border-(--color-border) bg-(--color-background-secondary)">
            {sidebar}
          </aside>
        )}
        <main className="flex flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
