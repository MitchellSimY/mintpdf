# MintPDF 2 — Project Plan

MintPDF is a free, MIT-licensed desktop PDF toolkit for Windows, macOS and Linux.
Everything runs on the user's computer: no accounts, no license keys, no telemetry.
New in v2: an optional local AI assistant (LLM + OCR) that reads and answers questions about a PDF without anything leaving the machine.

## Decisions

| Topic | Decision |
|---|---|
| Name | MintPDF |
| License | MIT |
| Platforms | Windows, macOS, Linux |
| Accounts / licensing | None. Removed entirely. |
| Telemetry | None |
| AI | Opt-in. App is fully usable with no model installed. |
| v1 AI scope | Summarize, Q&A, page citations, OCR for scanned pages |

## Architecture

```
┌──────────────────── Tauri 2 app ───────────────────┐
│ React UI (Vite, Tailwind 4)                        │
│  ├─ PDF tools: viewer, split, merge, sign, pages   │
│  ├─ "Ask this PDF" panel (chat + page citations)   │
│  └─ Settings → AI Models (download / manage)       │
│                                                    │
│ Rust core                                          │
│  ├─ File I/O (binary IPC)                          │
│  ├─ Model manager: catalog, resumable download,    │
│  │   SHA-256 verify, disk/RAM/GPU checks           │
│  ├─ Sidecar lifecycle for the LLM engine           │
│  └─ Document index: extracted text, OCR cache      │
│                                                    │
│ Sidecar: llama.cpp `llama-server`                  │
│  └─ bound to 127.0.0.1 on a random port            │
└────────────────────────────────────────────────────┘
Models: GGUF files in the app data dir, downloaded only on request.
```

### Technical choices

- **LLM runtime:** llama.cpp `llama-server` (pinned to v1.1.1, build b12977), downloaded on first AI use rather than bundled, so the installer stays small for people who never use AI. Metal build on macOS, Vulkan (with CPU fallback) on Windows and Linux. SHA-256 checked.
- **Models:** curated catalog in `src-tauri/src/ai/catalog.rs`: Qwen 3.5 2B / 4B / 9B (Apache-2.0, Q4_K_M, 1.3 / 3.0 / 5.7 GB), recommended by RAM. URLs pinned to a Hugging Face commit; resumable downloads, SHA-256 checked before use.
- **Engine hardening:** 127.0.0.1 only, random port and API key, `--no-ui --no-agent --offline --no-slots`, CORS locked, `LLAMA_*` env vars stripped, process killed with MintPDF (Windows job object, Linux parent-death signal).
- **OCR:** use the PDF's text layer first. OCR only image-only pages, with Tesseract via `tesseract.js` 7 (WASM, bundled). 17 language packs downloaded on demand (SHA-256 pinned) and served to the worker over a restricted `mintpdf-ocr://` scheme.
- **Chat with PDF:** whole document in context when it fits; otherwise keyword (BM25) retrieval over page chunks. Long summaries are done part by part, then combined. Answers cite pages; clicking a citation jumps to the page. Embeddings are a v1.1 option.
- **PDF engine:** `pdf.js` for rendering and text, `pdf-lib` (or the maintained `@cantoo/pdf-lib` fork) for editing.
- **Network:** only model/OCR-pack downloads and the update check, enforced through Tauri capabilities and CSP.
- **Updates:** Tauri updater reading `latest.json` from GitHub Releases.

## Phases

### Phase 0 — Repo setup
- [x] Fresh git repo, MIT LICENSE, README, CONTRIBUTING, CODE_OF_CONDUCT
- [x] Issue / PR templates
- [x] CI skeleton

### Phase 1 — Foundation
- [x] Scaffold Tauri 2 + React 19 + Vite + Tailwind 4 + TypeScript
- [x] Port design system, light/dark theme, app layout, title bar
- [x] Fast binary file read/write commands
- [ ] CI: unsigned builds for Windows, macOS (arm64 + x64), Linux on every PR (workflow written; first run pending on GitHub)

### Phase 2 — PDF tools
- [x] Split (by selection or typed range; one PDF, or one PDF per page into a folder without overwriting)
- [x] Merge (several files, colour-tagged pages, add more by button or drag-and-drop)
- [x] Page editor (reorder by mouse or keyboard, rotate, duplicate, delete)
- [x] Sign (draw / type with bundled fonts / place, move, resize; correct on rotated and cropped pages)
- [x] PDF viewer with selectable text layer, page navigation and zoom
- [x] Open PDFs passed on the command line ("Open with MintPDF" on Windows/Linux)

Deferred from Phase 2:
- Password-protected PDFs (currently a clear error message)
- ~~macOS "Open with"~~ (done in Phase 5)
- Undo/redo in the page editor

### Phase 3 — Local AI foundation
- [x] Settings → On-device AI screen (hardware and GPU, recommended model, size, progress, pause/resume, delete, remove all)
- [x] Model catalog + download manager in Rust (resume, checksum, disk-space check)
- [x] `llama-server` engine: start on demand, health check, idle shutdown after 10 min, stop on exit/crash
- [x] Streaming chat API for Phase 4 (`ai_chat`, cancellable) and a "Try it" prompt
- [x] App works normally when no model is installed

Deferred from Phase 3:
- macOS: engine isn't killed if MintPDF crashes (it is on normal exit)
- Linux/macOS engine start not yet tested on real machines (CI compiles them)
- Optional vision projector (mmproj) for reading scanned pages with the model itself

### Phase 4 — Document intelligence
- [x] Per-page text extraction, OCR fallback for scanned pages with progress and language choice
- [x] "Ask this PDF" panel in the viewer: Summarize, Q&A with follow-ups, page citations, Stop
- [x] Per-document cache keyed by file hash (in memory for the session)

Deferred from Phase 4:
- Persisting extracted/OCR text between sessions (kept in memory only, for privacy)
- Embedding-based retrieval for better answers on long documents
- Using the model's vision projector to read complex scans (tables, handwriting)

### Phase 5 — Release
- [x] Release workflow: tag `v*` → draft GitHub Release with Windows, macOS (Apple silicon + Intel) and Linux installers, `latest.json` and `SHA256SUMS.txt`
- [x] Auto-updater via GitHub Releases, signed with MintPDF's update key; daily check with an off switch
- [x] Version bump script, CHANGELOG.md, RELEASING.md
- [x] "Open with MintPDF" file association; files forwarded to the running window; macOS open events
- [x] Installer settings: per-user Windows install, macOS 12+ with ad-hoc signature
- [x] Cheap CI: one Linux job per push; full platform builds on demand
- [ ] First release from a public repo (downloads and updates need it public)
- [ ] Test installers on macOS and Linux
- [ ] Code signing (optional): SignPath Foundation for Windows once public; Apple notarization needs a paid account

### Phase 6 — Website (mintpdf.app, separate repo)
- [ ] Static Next.js site: Home, Features, Download (latest GitHub release), Changelog, Privacy, FAQ
- [ ] Remove auth, Stripe, Prisma, admin, affiliates, license keys
- [ ] Feature requests move to GitHub Discussions
- [ ] Free static hosting (GitHub Pages / Cloudflare Pages / Vercel)

## Removed from v1 (old app)

License activation and validation, OS keychain storage, grace period, onboarding license gate, survey/offline banners, obfuscation and UPX scripts, updater pointing at mintpdf.app.

## Risks

- **Bundle size:** sidecar binaries add tens of MB; models are separate downloads.
- **Weak hardware:** check RAM before download, recommend the smallest tier, set expectations about speed.
- **Windows GPUs:** Vulkan by default, CPU fallback; CUDA build later.
- **llama.cpp churn:** pin the version, upgrade deliberately.
- **Antivirus flags:** sign the sidecars along with the app.
