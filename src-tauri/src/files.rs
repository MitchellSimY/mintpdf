//! Binary file access for the UI.
//!
//! Bytes move over Tauri's raw IPC channel (an `ArrayBuffer` on the JS side)
//! instead of being serialized as a JSON array of numbers, which is very slow
//! for large PDFs.

use percent_encoding::percent_decode_str;
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};

/// Header that carries the destination path for `write_file`.
/// The UI percent-encodes it so non-ASCII file names survive.
const PATH_HEADER: &str = "x-mintpdf-path";

/// Reads a file and returns its raw bytes.
#[tauri::command]
pub async fn read_file(path: String) -> Result<Response, String> {
    let bytes = tokio_read(PathBuf::from(path)).await?;
    Ok(Response::new(bytes))
}

/// Writes the raw request body to the path given in the `x-mintpdf-path` header.
///
/// The file is written to a temporary sibling first and then renamed, so a
/// failed write never leaves a half-written PDF in place of the user's file.
#[tauri::command]
pub async fn write_file(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw bytes".into());
    };

    let encoded = request
        .headers()
        .get(PATH_HEADER)
        .ok_or("missing destination path")?
        .to_str()
        .map_err(|_| "invalid destination path")?;
    let path = PathBuf::from(
        percent_decode_str(encoded)
            .decode_utf8()
            .map_err(|_| "destination path is not valid UTF-8")?
            .into_owned(),
    );

    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || write_atomic(&path, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

/// Returns which of the given paths already exist, so the UI can avoid overwriting files.
#[tauri::command]
pub fn existing_paths(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .filter(|p| std::path::Path::new(p).exists())
        .collect()
}

async fn tokio_read(path: PathBuf) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::read(&path).map_err(|e| format!("Could not read {}: {e}", path.display()))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_atomic(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    let file_name = path
        .file_name()
        .ok_or("destination has no file name")?
        .to_string_lossy();
    let tmp = path.with_file_name(format!(".{file_name}.mintpdf-tmp"));

    std::fs::write(&tmp, bytes).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Could not save {}: {e}", path.display())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("mintpdf-test-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn write_atomic_round_trips_and_replaces() {
        let dir = temp_dir("roundtrip");
        // Non-ASCII name: the UI percent-encodes paths, so these must work.
        let path = dir.join("résumé 履歴書.pdf");

        write_atomic(&path, b"%PDF-1.7 first").unwrap();
        write_atomic(&path, b"%PDF-1.7 second").unwrap();

        assert_eq!(std::fs::read(&path).unwrap(), b"%PDF-1.7 second");
        // No temporary file is left behind.
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn write_atomic_fails_cleanly_for_missing_folder() {
        let dir = temp_dir("missing");
        let path = dir.join("no-such-folder").join("out.pdf");
        assert!(write_atomic(&path, b"%PDF").is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn percent_encoded_path_decodes() {
        // Matches JS encodeURIComponent("C:\\Users\\Zoë\\doc.pdf").
        let decoded = percent_decode_str("C%3A%5CUsers%5CZo%C3%AB%5Cdoc.pdf")
            .decode_utf8()
            .unwrap();
        assert_eq!(decoded, "C:\\Users\\Zoë\\doc.pdf");
    }
}
