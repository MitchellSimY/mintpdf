# Contributing to MintPDF

Thanks for helping. Bug reports, feature ideas, docs fixes and code are all welcome.

## Before you start

- For a bug, open an issue with steps to reproduce, your OS, and the MintPDF version.
- For a larger change, open an issue or discussion first so we can agree on the approach.
- Please don't attach private documents to issues. Make a minimal PDF that shows the problem instead.

## Development setup

1. Install Node.js 20+, Rust (stable), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.
2. `npm install`
3. `npm run tauri dev`

## Before opening a pull request

```bash
npm run format        # Prettier
npm run typecheck
npm test              # Vitest
npm run build
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

## Guidelines

- Keep MintPDF local-first. New features must not upload user documents or add telemetry.
- Any new network request needs a clear reason and must be opt-in.
- Keep pull requests focused on one change.
- Match the existing code style and the design tokens in `src/styles/theme.css`.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
