import { useEffect, useRef, useState, type ReactNode } from "react";
import logo from "../../assets/logo.svg";
import AiWarning from "../../components/AiWarning";
import Icon, { type IconName } from "../../components/Icon";
import { useTheme, type Theme } from "../../contexts/ThemeContext";
import { aiStatus, formatSize } from "../../lib/ai";
import { autoCheckEnabled, setAutoCheck } from "../../lib/updates";

export const ONBOARDED_KEY = "mintpdf.onboarded";

/** What to do when the tour ends. */
export type OnboardingNext = "home" | "open" | "ai";

const STEPS = ["Welcome", "Tools", "AI assistant", "Preferences", "Ready"] as const;

interface Recommendation {
  name: string;
  size: number;
}

export default function Onboarding({ onFinish }: { onFinish: (next: OnboardingNext) => void }) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [setUpAi, setSetUpAi] = useState(false);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const last = step === STEPS.length - 1;

  // The model this computer would get, for the AI step.
  useEffect(() => {
    void aiStatus()
      .then((s) => {
        const model = s.models.find((m) => m.id === s.recommendedModel);
        if (model && s.runtime.available) setRecommendation({ name: model.name, size: model.size });
      })
      .catch(() => {});
  }, []);

  const go = (to: number) => {
    if (to < 0 || to >= STEPS.length) return;
    setDirection(to > step ? "forward" : "back");
    setStep(to);
  };

  const finish = (next: OnboardingNext) => {
    localStorage.setItem(ONBOARDED_KEY, "1");
    onFinish(next);
  };

  // Focus the main action of each step, so Enter always moves on.
  useEffect(() => {
    primary.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight" && !last) go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to MintPDF"
      className="onboarding fixed inset-0 z-[60] flex flex-col overflow-hidden bg-(--color-background) text-(--color-text-primary)"
    >
      <div aria-hidden="true" className="onboarding-glow" />

      <header className="relative flex h-14 shrink-0 items-center justify-between px-6">
        <div className="flex items-center gap-2">
          <img src={logo} alt="" className="h-6 w-6" />
          <span className="text-heading font-serif">MintPDF</span>
        </div>
        <ol className="flex items-center gap-1.5" aria-label="Progress">
          {STEPS.map((name, i) => (
            <li key={name}>
              <button
                aria-label={`${name}${i === step ? " (current)" : ""}`}
                aria-current={i === step ? "step" : undefined}
                onClick={() => go(i)}
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  i === step
                    ? "w-8 bg-(--color-accent)"
                    : i < step
                      ? "w-3 bg-(--color-accent) opacity-50"
                      : "w-3 bg-(--color-border-strong)"
                }`}
              />
            </li>
          ))}
        </ol>
        <div className="w-24 text-right">
          {!last && (
            <button className="btn-ghost rounded-md px-3 py-1.5 text-sm" onClick={() => finish("home")}>
              Skip
            </button>
          )}
        </div>
      </header>

      <p className="sr-only" aria-live="polite">
        Step {step + 1} of {STEPS.length}: {STEPS[step]}
      </p>

      <main className="relative flex flex-1 items-center justify-center overflow-y-auto px-8 py-6">
        <div key={step} className={`w-full max-w-[720px] ${direction === "forward" ? "onb-in" : "onb-in-back"}`}>
          {step === 0 && <Welcome />}
          {step === 1 && <Tools />}
          {step === 2 && <Assistant recommendation={recommendation} setUpAi={setUpAi} onChange={setSetUpAi} />}
          {step === 3 && <Preferences />}
          {step === 4 && <Ready setUpAi={setUpAi} />}
        </div>
      </main>

      <footer className="relative flex h-20 shrink-0 items-center justify-between px-8">
        <button
          className={`btn-ghost flex items-center gap-1.5 rounded-md px-3 py-2 text-sm ${step === 0 ? "invisible" : ""}`}
          onClick={() => go(step - 1)}
        >
          <Icon name="back" size={14} /> Back
        </button>

        {last ? (
          <div className="flex items-center gap-2">
            <button className="btn-ghost rounded-md px-4 py-2 text-sm" onClick={() => finish("home")}>
              Go to home screen
            </button>
            {setUpAi ? (
              <>
                <button className="btn-secondary rounded-md px-4 py-2 text-sm" onClick={() => finish("open")}>
                  Open a PDF
                </button>
                <button
                  ref={primary}
                  className="btn-primary flex items-center gap-1.5 rounded-md px-5 py-2 text-sm"
                  onClick={() => finish("ai")}
                >
                  <Icon name="sparkle" size={14} /> Set up AI
                </button>
              </>
            ) : (
              <button
                ref={primary}
                className="btn-primary flex items-center gap-1.5 rounded-md px-5 py-2 text-sm"
                onClick={() => finish("open")}
              >
                <Icon name="upload" size={14} /> Open a PDF
              </button>
            )}
          </div>
        ) : (
          <button
            ref={primary}
            className="btn-primary flex items-center gap-1.5 rounded-md px-5 py-2 text-sm"
            onClick={() => go(step + 1)}
          >
            {step === 0 ? "Get started" : "Continue"} <Icon name="arrowRight" size={14} />
          </button>
        )}
      </footer>
    </div>
  );
}

function Title({ eyebrow, title, children }: { eyebrow?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="text-center">
      {eyebrow && <div className="mb-3 flex justify-center">{eyebrow}</div>}
      <h1 className="text-display">{title}</h1>
      {children && <p className="text-body mx-auto mt-3 max-w-xl text-(--color-text-secondary)">{children}</p>}
    </div>
  );
}

function Welcome() {
  const points: { icon: IconName; title: string; detail: string }[] = [
    { icon: "gift", title: "Free, for good", detail: "No accounts, ads or upgrades." },
    { icon: "shield", title: "Private by design", detail: "Your files never leave this computer." },
    { icon: "code", title: "Open source", detail: "MIT licensed. Anyone can check the code." },
  ];
  return (
    <div className="flex flex-col items-center gap-9">
      <div className="onb-float relative">
        <div className="flex h-28 w-28 items-center justify-center rounded-[32px] bg-(--color-surface) shadow-(--shadow-xl) ring-1 ring-(--color-border)">
          <img src={logo} alt="" className="h-16 w-16" />
        </div>
        <span className="onb-orbit absolute -top-2 -right-3 flex h-9 w-9 items-center justify-center rounded-full bg-(--color-accent) text-(--color-accent-foreground) shadow-(--shadow-md)">
          <Icon name="sparkle" size={16} />
        </span>
      </div>
      <Title title="Welcome to MintPDF">The PDF toolkit that keeps your documents on your computer.</Title>
      <ul className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
        {points.map((p, i) => (
          <li
            key={p.title}
            className="onb-rise surface-elevated flex flex-col items-center gap-2 rounded-(--radius-lg) px-4 py-5 text-center"
            style={{ animationDelay: `${150 + i * 90}ms` }}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-(--color-accent-soft) text-(--color-accent)">
              <Icon name={p.icon} size={17} />
            </span>
            <span className="text-body font-semibold">{p.title}</span>
            <span className="text-caption text-(--color-text-secondary)">{p.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tools() {
  const tools: { icon: IconName; title: string; detail: string }[] = [
    { icon: "eye", title: "Read", detail: "A fast viewer with selectable text and zoom." },
    { icon: "split", title: "Split", detail: "Pull out the pages you need." },
    { icon: "merge", title: "Merge", detail: "Combine files into one PDF." },
    { icon: "pages", title: "Edit pages", detail: "Reorder, rotate, duplicate and delete." },
    { icon: "sign", title: "Sign", detail: "Draw or type a signature and place it." },
    { icon: "sparkle", title: "Ask", detail: "Summaries and answers about any PDF." },
  ];
  return (
    <div className="flex flex-col gap-8">
      <Title title="Everyday PDF jobs, done in seconds">
        Everything runs locally, so it's fast and works without the internet.
      </Title>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tools.map((t, i) => (
          <li
            key={t.title}
            className="onb-rise surface-elevated flex flex-col gap-2 rounded-(--radius-lg) p-4"
            style={{ animationDelay: `${80 + i * 60}ms` }}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-(--radius-md) bg-(--color-accent-soft) text-(--color-accent)">
              <Icon name={t.icon} size={17} />
            </span>
            <span className="text-body font-semibold">{t.title}</span>
            <span className="text-caption text-(--color-text-secondary)">{t.detail}</span>
          </li>
        ))}
      </ul>
      <p className="text-caption text-center text-(--color-text-secondary)">
        Tip: drop PDFs anywhere on the window, or right-click a PDF and choose{" "}
        <span className="font-medium text-(--color-text-primary)">Open with MintPDF</span>.
      </p>
    </div>
  );
}

function Assistant({
  recommendation,
  setUpAi,
  onChange,
}: {
  recommendation: Recommendation | null;
  setUpAi: boolean;
  onChange: (value: boolean) => void;
}) {
  const choices = [
    {
      value: true,
      title: "Set it up after the tour",
      detail: recommendation
        ? `We'll suggest ${recommendation.name} for this computer (${formatSize(recommendation.size)} download).`
        : "Pick a model that suits this computer.",
    },
    { value: false, title: "Maybe later", detail: "You can turn it on any time in Settings." },
  ];

  return (
    <div className="flex flex-col gap-8">
      <Title
        eyebrow={
          <span className="text-footnote rounded-full bg-(--color-accent-soft) px-2.5 py-1 font-semibold tracking-wide text-(--color-text-accent) uppercase">
            Optional
          </span>
        }
        title="An AI assistant that stays private"
      >
        Ask questions about a PDF and get answers that point to the right page. The AI runs on this computer, so nothing
        is uploaded.
      </Title>

      {/* A sample of what answers look like. */}
      <div className="onb-rise mx-auto flex w-full max-w-md flex-col gap-3" aria-hidden="true">
        <div className="text-caption self-end rounded-(--radius-lg) rounded-br-sm bg-(--color-accent) px-3 py-2 text-(--color-accent-foreground)">
          When is payment due?
        </div>
        <div className="text-caption surface-elevated self-start rounded-(--radius-lg) rounded-bl-sm px-3 py-2.5">
          Within 30 days of the invoice date
          <span className="ml-1 rounded-full bg-(--color-accent-soft) px-1.5 text-[11px] font-semibold text-(--color-text-accent)">
            p. 2
          </span>
          . Late payments add 1.5% interest per month
          <span className="ml-1 rounded-full bg-(--color-accent-soft) px-1.5 text-[11px] font-semibold text-(--color-text-accent)">
            p. 2
          </span>
          .
        </div>
      </div>

      <AiWarning variant="banner" className="mx-auto w-full max-w-md" />

      <div role="radiogroup" aria-label="AI assistant" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {choices.map((c) => (
          <button
            key={String(c.value)}
            role="radio"
            aria-checked={setUpAi === c.value}
            aria-label={c.title}
            aria-describedby={`ai-choice-${c.value}`}
            onClick={() => onChange(c.value)}
            className={`flex items-start gap-3 rounded-(--radius-lg) border-2 p-4 text-left transition-colors ${
              setUpAi === c.value
                ? "border-(--color-accent) bg-(--color-accent-soft)"
                : "border-(--color-border) hover:border-(--color-border-strong)"
            }`}
          >
            <span
              className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${
                setUpAi === c.value
                  ? "border-(--color-accent) bg-(--color-accent) shadow-[inset_0_0_0_2px_var(--color-surface)]"
                  : "border-(--color-border-strong)"
              }`}
            />
            <span>
              <span className="text-body block font-medium">{c.title}</span>
              <span id={`ai-choice-${c.value}`} className="text-caption text-(--color-text-secondary)">
                {c.detail}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ThemePreview({ mode }: { mode: Theme }) {
  const pane = (dark: boolean) => (
    <div className={`flex h-full flex-1 flex-col gap-1 p-1.5 ${dark ? "bg-[#1c1c1e]" : "bg-[#fafafa]"}`}>
      <div className={`h-1.5 w-8 rounded-full ${dark ? "bg-[#48484a]" : "bg-[#d2d2d7]"}`} />
      <div className="flex flex-1 gap-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`flex-1 rounded-sm ${dark ? "bg-[#2c2c2e]" : "bg-white shadow-sm"}`} />
        ))}
      </div>
      <div className="h-1.5 w-5 rounded-full bg-[#53ae71]" />
    </div>
  );
  return (
    <div className="flex h-20 overflow-hidden rounded-md ring-1 ring-black/10">
      {mode === "light" && pane(false)}
      {mode === "dark" && pane(true)}
      {mode === "system" && (
        <>
          {pane(false)}
          {pane(true)}
        </>
      )}
    </div>
  );
}

function Preferences() {
  const { theme, setTheme } = useTheme();
  const [auto, setAuto] = useState(autoCheckEnabled);
  const themes: { value: Theme; label: string }[] = [
    { value: "system", label: "Match my computer" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <Title title="Make it yours">You can change these later in Settings.</Title>

      <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-3">
        {themes.map((t) => (
          <button
            key={t.value}
            role="radio"
            aria-checked={theme === t.value}
            aria-label={t.label}
            onClick={() => setTheme(t.value)}
            className={`flex flex-col gap-2.5 rounded-(--radius-lg) border-2 p-2.5 text-left transition-colors ${
              theme === t.value
                ? "border-(--color-accent) bg-(--color-accent-soft)"
                : "border-(--color-border) hover:border-(--color-border-strong)"
            }`}
          >
            <ThemePreview mode={t.value} />
            <span className="text-caption flex items-center justify-between px-0.5 font-medium">
              {t.label}
              {theme === t.value && <Icon name="check" size={14} className="text-(--color-accent)" />}
            </span>
          </button>
        ))}
      </div>

      <label className="surface-elevated flex cursor-pointer items-center justify-between gap-6 rounded-(--radius-lg) px-5 py-4">
        <span className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-accent-soft) text-(--color-accent)">
            <Icon name="refresh" size={15} />
          </span>
          <span>
            <span className="text-body block font-medium">Check for updates automatically</span>
            <span className="text-caption text-(--color-text-secondary)">
              Once a day MintPDF asks GitHub if there's a newer version. Nothing about you or your files is sent.
            </span>
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked);
            setAutoCheck(e.target.checked);
          }}
          className="h-4 w-4 shrink-0 accent-(--color-accent)"
        />
      </label>
    </div>
  );
}

const MOD_KEY = /mac/i.test(navigator.userAgent) ? "⌘" : "Ctrl";

function Ready({ setUpAi }: { setUpAi: boolean }) {
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="onb-pop flex h-24 w-24 items-center justify-center rounded-full bg-(--color-accent) text-(--color-accent-foreground) shadow-(--shadow-xl)">
        <Icon name="check" size={44} strokeWidth={2.5} />
      </div>
      <Title title="You're all set">
        {setUpAi
          ? "Next, pick an AI model. You can keep using every PDF tool while it downloads."
          : "Open a PDF to get started, or look around first."}
      </Title>
      <div className="text-caption flex flex-wrap justify-center gap-x-6 gap-y-2 text-(--color-text-secondary)">
        <span>
          <kbd className="onb-kbd">{MOD_KEY}</kbd> + <kbd className="onb-kbd">scroll</kbd> to zoom
        </span>
        <span>
          <kbd className="onb-kbd">{MOD_KEY}</kbd> + <kbd className="onb-kbd">A</kbd> selects all pages
        </span>
        <span>Drop PDFs on the window to open them</span>
      </div>
    </div>
  );
}
