import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppLayout from "../components/AppLayout";
import { useTheme, type Theme } from "../contexts/ThemeContext";
import { ISSUES_URL, REPO_URL } from "../lib/links";
import UpdatesSection from "./settings/UpdatesSection";

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="surface-elevated rounded-(--radius-lg)">
      <h2 className="text-caption border-b border-(--color-border) px-5 py-3 font-semibold text-(--color-text-secondary) uppercase tracking-wide">
        {title}
      </h2>
      <div className="divide-y divide-(--color-border)">{children}</div>
    </section>
  );
}

function Row({ label, detail, children }: { label: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div>
        <p className="text-body">{label}</p>
        {detail && <p className="text-caption mt-0.5 text-(--color-text-secondary)">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsScreen() {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [version, setVersion] = useState("");

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(""));
  }, []);

  return (
    <AppLayout title="Settings" onBack={() => navigate(-1)} hideSettings>
      <div className="scroll-container flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 px-8 py-10 animate-fade-in">
          <Section title="Appearance">
            <Row label="Theme">
              <div
                role="radiogroup"
                aria-label="Theme"
                className="flex gap-1 rounded-(--radius-md) border border-(--color-border) bg-(--color-background-secondary) p-1"
              >
                {THEMES.map((t) => (
                  <button
                    key={t.value}
                    role="radio"
                    aria-checked={theme === t.value}
                    onClick={() => setTheme(t.value)}
                    className={`rounded-(--radius-sm) px-3 py-1.5 text-sm font-medium transition-colors ${
                      theme === t.value
                        ? "bg-(--color-surface) text-(--color-text-primary) shadow-sm"
                        : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </Row>
          </Section>

          <Section title="On-device AI">
            <Row
              label="AI models"
              detail="Optional. Summarize PDFs and ask questions about them with AI that runs on this computer."
            >
              <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={() => navigate("/settings/ai")}>
                Manage
              </button>
            </Row>
          </Section>

          <Section title="Updates">
            <UpdatesSection version={version} />
          </Section>

          <Section title="Privacy">
            <Row
              label="Your files stay on this computer"
              detail="MintPDF has no accounts and collects no data. It only goes online to download AI files you ask for and to check for updates (which you can turn off above)."
            />
          </Section>

          <Section title="About">
            <Row label="MintPDF" detail={version ? `Version ${version} · MIT License` : "MIT License"} />
            <Row label="Source code" detail="MintPDF is free and open source.">
              <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={() => openUrl(REPO_URL)}>
                View on GitHub
              </button>
            </Row>
            <Row label="Welcome tour" detail="See the introduction to MintPDF again.">
              <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={() => navigate("/?welcome=1")}>
                Show tour
              </button>
            </Row>
            <Row label="Report a problem">
              <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={() => openUrl(ISSUES_URL)}>
                Open an issue
              </button>
            </Row>
          </Section>
        </div>
      </div>
    </AppLayout>
  );
}
