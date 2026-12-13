//! Opening PDFs from outside the app: "Open with MintPDF", double-clicking a
//! PDF, or dragging one onto the app icon.
//!
//! - Windows/Linux pass files as command-line arguments. If MintPDF is already
//!   running, the single-instance plugin forwards them to the running window.
//! - macOS sends an "opened" event, which can arrive before the UI has loaded.
//!
//! Files that arrive before the UI is ready wait in `pending`; afterwards they
//! are sent to the UI as an `open-files` event.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct OpenState {
    ui_ready: AtomicBool,
    pending: Mutex<Vec<String>>,
}

/// PDF paths among command-line arguments (skipping the program name).
pub fn pdf_args<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|arg| arg.to_lowercase().ends_with(".pdf") && Path::new(arg).is_file())
        .collect()
}

/// Hands files to the UI now, or keeps them until it asks.
pub fn deliver(app: &AppHandle, files: Vec<String>) {
    if files.is_empty() {
        return;
    }
    let state = app.state::<OpenState>();
    if state.ui_ready.load(Ordering::SeqCst) {
        app.emit("open-files", files).ok();
    } else {
        state.pending.lock().unwrap().extend(files);
    }
}

/// Brings the main window to the front (used when a second launch is forwarded here).
pub fn focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        window.unminimize().ok();
        window.set_focus().ok();
    }
}

/// Called once by the UI when it's ready: returns the files MintPDF was opened with.
#[tauri::command]
pub fn launch_files(state: tauri::State<'_, OpenState>) -> Vec<String> {
    let mut files = pdf_args(std::env::args());
    files.append(&mut state.pending.lock().unwrap());
    state.ui_ready.store(true, Ordering::SeqCst);
    files
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_existing_pdfs_from_arguments() {
        let dir = tempfile::tempdir().unwrap();
        let pdf = dir.path().join("Report.PDF");
        std::fs::write(&pdf, b"%PDF").unwrap();
        let pdf = pdf.to_string_lossy().into_owned();

        let args = vec![
            "mintpdf.exe".to_string(),
            pdf.clone(),
            "--flag".into(),
            "missing.pdf".into(),
            dir.path().join("notes.txt").to_string_lossy().into_owned(),
        ];
        assert_eq!(pdf_args(args), vec![pdf]);
    }
}
