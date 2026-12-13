<div align="center">

<img src="src/assets/logo.svg" width="88" alt="MintPDF logo" />

# MintPDF

**The free, open-source PDF toolkit that keeps your files on your computer.**

Split, merge, edit and sign PDFs, and ask questions about them with AI that runs entirely on your own machine.<br/>
No account. No subscription. No uploads.

[![Latest release](https://img.shields.io/github/v/release/MitchellSimY/mintpdf?label=release&color=53ae71)](https://github.com/MitchellSimY/mintpdf/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-53ae71)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-1d1d1f)](#download)
[![CI](https://github.com/MitchellSimY/mintpdf/actions/workflows/ci.yml/badge.svg)](https://github.com/MitchellSimY/mintpdf/actions/workflows/ci.yml)
[![Telemetry: none](https://img.shields.io/badge/telemetry-none-53ae71)](#privacy)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24c8db)](https://tauri.app)

[**Website**](https://mintpdf.app) · [**Download**](https://github.com/MitchellSimY/mintpdf/releases/latest) · [Features](#features) · [On-device AI](#on-device-ai) · [Build from source](#build-from-source) · [Contributing](CONTRIBUTING.md)

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-dark.png" />
  <img src="docs/images/screenshot-light.png" alt="MintPDF showing a contract next to an AI summary that cites the pages each point comes from" width="900" />
</picture>

</div>

<br/>

## Why MintPDF?

Most PDF tools either cost money, upload your documents to someone else's server, or both. MintPDF does the
everyday jobs, from splitting and merging to signing and summarizing, **entirely on your computer**.

- **Free, for good.** No trial, no paid tier, no ads, no account. MIT licensed.
- **Private by design.** Documents never leave your machine. No analytics, no tracking.
- **Works offline.** Every tool works without the internet, including the AI once it's downloaded.
- **Fast and native.** A small, quick desktop app for Windows, macOS and Linux.\

## I'm trying to install it, but my system says it's from an unidentified developer. Are you trying to hack me?

No, I'm just broke. With desktop applications for both Mac and Windows, you need to pay for a "code-signing certificate" or a developer account, to prove your identity. I can't afford that yet, so your system warns you the first time you run it. You can safely ignore the warning and run the app.

## Features

| Tool             | What it does                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| **Viewer**       | Crisp pages, selectable text, smooth zoom and page navigation, even for long documents.            |
| **Split**        | Pick pages by clicking or typing a range like `1-3, 5`. Save them as one PDF or one file per page. |
| **Merge**        | Combine any number of PDFs. Pages are colour-coded by file and can be dragged into any order.      |
| **Edit pages**   | Reorder (by mouse or keyboard), rotate, duplicate and delete pages in a visual grid.               |
| **Sign**         | Draw or type a signature, then place and resize it. Correct on rotated and cropped pages.          |
| **Ask this PDF** | Summaries and answers about any document, with clickable page citations.                           |
| **OCR**          | Reads scanned pages with text recognition in 17 languages.                                         |

And the details that make it pleasant to use: light and dark themes, drag-and-drop, "Open with MintPDF" from your
file manager, saving that never silently overwrites files, keyboard support throughout, and signed automatic updates.

## On-device AI

MintPDF can summarize a document and answer questions about it, using an AI model that runs **on your computer**.
It's completely optional: every other tool works without it.

1. **Choose a model** in _Settings → On-device AI_. MintPDF looks at your memory and graphics card and recommends one.
2. **Download it once.** The AI engine ([llama.cpp](https://github.com/ggml-org/llama.cpp)) and the model are
   downloaded on request and checked against pinned SHA-256 hashes before use.
3. **Ask away.** Open a PDF, click **Ask**, and get answers that cite the pages they come from. Click a citation to
   jump there. Long documents are searched for the relevant passages; scanned pages are read with OCR first.

| Model       | Download | Best for                                       |
| ----------- | -------- | ---------------------------------------------- |
| Qwen 3.5 2B | 1.3 GB   | Any computer with 8 GB of memory               |
| Qwen 3.5 4B | 3.0 GB   | 16 GB of memory                                |
| Qwen 3.5 9B | 5.7 GB   | 24 GB or more, or a recent GPU / Apple silicon |

All models are [Qwen 3.5](https://huggingface.co/Qwen) (Apache-2.0). The engine runs GPU-accelerated where possible:
Metal on Apple silicon, Vulkan on Windows and Linux, with a CPU fallback.

> [!WARNING]
> AI Results may be incorrect. Use AI responses with caution.
> Answers show the pages they come from so you can check them. Don't rely on AI output alone for important decisions.

## Privacy

Rather than promising privacy, here is everything MintPDF ever sends over the internet:

| What                                           | When                                                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Your documents                                 | **Never**                                                                                                      |
| Analytics, tracking, usage data, crash reports | **Never**                                                                                                      |
| Account details                                | **There are no accounts**                                                                                      |
| Update check                                   | Once a day, a request to GitHub for the latest version number. Can be turned off.                              |
| AI engine, models, OCR languages               | Only when you choose to download them, from GitHub, Hugging Face and jsDelivr. Every file is SHA-256 verified. |

The local AI engine only listens on `127.0.0.1`, behind a random port and key, with its web UI, tools and network
access switched off.

## Download

Get the latest version from [**Releases**](https://github.com/MitchellSimY/mintpdf/releases/latest) or
[mintpdf.app](https://mintpdf.app).

| Platform                 | File                                      | Requirements                |
| ------------------------ | ----------------------------------------- | --------------------------- |
| **Windows**              | `MintPDF_x.y.z_x64-setup.exe` (or `.msi`) | Windows 10 or 11, 64-bit    |
| **macOS**, Apple silicon | `MintPDF_x.y.z_aarch64.dmg`               | macOS 12 or later           |
| **macOS**, Intel         | `MintPDF_x.y.z_x64.dmg`                   | macOS 12 or later           |
| **Linux**                | `.AppImage`, `.deb` or `.rpm`             | 64-bit, recent distribution |

> [!NOTE]
> MintPDF isn't code-signed yet, so your system warns you the first time.
> **Windows:** click _More info → Run anyway_. **macOS:** open _System Settings → Privacy & Security_ and click
> _Open Anyway_. **Linux:** `chmod +x MintPDF_*.AppImage`. Every release includes `SHA256SUMS.txt` to verify downloads.

## Build from source

**Prerequisites:** [Node.js](https://nodejs.org/) 20+, [Rust](https://rustup.rs/) (stable), and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
git clone https://github.com/MitchellSimY/mintpdf.git
cd mintpdf
npm install
npm run tauri dev       # run the app with hot reload
npm run tauri build     # build an installer for your OS
```

| Command                      | What it does                                         |
| ---------------------------- | ---------------------------------------------------- |
| `npm run tauri dev`          | Run the desktop app in development                   |
| `npm run typecheck`          | TypeScript checks                                    |
| `npm test`                   | Unit tests (Vitest)                                  |
| `npm run format`             | Format with Prettier                                 |
| `cargo test`                 | Rust tests (run in `src-tauri/`)                     |
| `npm run version:bump x.y.z` | Prepare a release (see [RELEASING.md](RELEASING.md)) |

## Architecture

```mermaid
flowchart LR
  subgraph App["MintPDF desktop app (Tauri 2)"]
    UI["React UI<br/>viewer · tools · Ask panel"]
    PDF["pdf.js + pdf-lib<br/>render and edit"]
    OCR["Tesseract (WebAssembly)<br/>scanned pages"]
    Core["Rust core<br/>files · downloads · AI engine"]
    UI --> PDF
    UI --> OCR
    UI -- "binary IPC" --> Core
  end
  Core -- "127.0.0.1 · random key" --> LLM["llama.cpp server<br/>Qwen 3.5 model"]
  Core -. "only when you ask<br/>SHA-256 verified" .-> Net["GitHub · Hugging Face · jsDelivr"]
```

| Layer                     | Built with                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Desktop shell             | [Tauri 2](https://tauri.app) (Rust)                                                                                |
| Interface                 | React 19, TypeScript, Vite, Tailwind CSS 4                                                                         |
| PDF rendering and editing | [pdf.js](https://github.com/mozilla/pdf.js), [pdf-lib](https://github.com/Hopding/pdf-lib)                         |
| On-device AI              | [llama.cpp](https://github.com/ggml-org/llama.cpp) with Qwen 3.5 models                                            |
| OCR                       | [Tesseract](https://github.com/tesseract-ocr/tesseract) via [tesseract.js](https://github.com/naptha/tesseract.js) |
| Tests                     | Vitest (TypeScript), cargo test (Rust), GitHub Actions                                                             |

<details>
<summary><b>Project structure</b></summary>

```
mintpdf/
├── src/                    React + TypeScript interface
│   ├── screens/            Home, viewer, page editor, sign, settings, onboarding
│   ├── components/         Shared UI (layout, dialogs, page thumbnails)
│   └── lib/                PDF operations, AI client, OCR, retrieval, citations
├── src-tauri/              Rust backend
│   └── src/
│       ├── ai/             Downloads, llama.cpp engine, chat streaming, OCR language packs
│       ├── files.rs        Fast binary file access with atomic saves
│       └── open.rs         "Open with MintPDF" and single-instance handling
├── scripts/                Build helpers and the release version bump
├── .github/workflows/      CI and release automation
└── docs/images/            Screenshots for this README
```

</details>

## Roadmap

MintPDF is under active development. Up next:

- [ ] Password-protected PDFs
- [ ] Undo and redo in the page editor
- [ ] Smarter answers on long documents (embedding search)
- [ ] Reading complex scans (tables, handwriting) with the model's vision support
- [ ] Code-signed builds

See [PLAN.md](PLAN.md) for the architecture decisions and full roadmap.

## Contributing

Contributions are very welcome: bug reports, ideas, docs and code. Please read [CONTRIBUTING.md](CONTRIBUTING.md)
and our [Code of Conduct](CODE_OF_CONDUCT.md) first. The one rule that never bends: **MintPDF stays local-first.**
New features must never upload documents or add tracking.

Found a bug? [Open an issue](https://github.com/MitchellSimY/mintpdf/issues/new/choose). Please don't attach private
documents; a small PDF that shows the problem is perfect.

## Acknowledgements

MintPDF stands on the shoulders of excellent open-source projects:
[Tauri](https://tauri.app) ·
[pdf.js](https://github.com/mozilla/pdf.js) ·
[pdf-lib](https://github.com/Hopding/pdf-lib) ·
[llama.cpp](https://github.com/ggml-org/llama.cpp) ·
[Qwen](https://huggingface.co/Qwen) ·
[Tesseract](https://github.com/tesseract-ocr/tesseract) and [tesseract.js](https://github.com/naptha/tesseract.js) ·
[dnd kit](https://dndkit.com) ·
[Fontsource](https://fontsource.org)

## License

MintPDF is released under the [MIT License](LICENSE). You're free to use, change and share it, including
commercially.

<div align="center">
<br/>
<sub>Made with care by <a href="https://labs.simy.dev">Simy Dev</a></sub>
</div>
