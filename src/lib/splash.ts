/**
 * Removes the launch splash (markup in index.html, styles in public/splash.css)
 * once the app is ready and the logo has been visible long enough to read.
 */
const MIN_VISIBLE_MS = 1200;
const REDUCED_MOTION_MS = 500;

let hidden = false;

export function hideSplash() {
  if (hidden) return;
  hidden = true;
  const splash = document.getElementById("splash");
  if (!splash) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = Math.max(0, (reduced ? REDUCED_MOTION_MS : MIN_VISIBLE_MS) - performance.now());
  window.setTimeout(() => {
    splash.classList.add("splash-hide");
    splash.addEventListener("transitionend", () => splash.remove(), { once: true });
    // In case the transition doesn't fire (e.g. reduced motion).
    window.setTimeout(() => splash.remove(), 800);
  }, wait);
}
