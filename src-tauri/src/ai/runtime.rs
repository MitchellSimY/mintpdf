//! Installs the llama.cpp engine (llama-server) into MintPDF's data folder.

use super::catalog::{self, ArchiveKind, RuntimePackage};
use super::download::{download_verified, DownloadError, Expected};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tokio_util::sync::CancellationToken;

const MARKER: &str = "mintpdf-runtime.json";

/// Written after a successful install; its presence means the engine is ready.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledRuntime {
    pub build: String,
    pub backend: String,
    /// llama-server, relative to the runtime folder.
    pub server: PathBuf,
}

pub fn runtime_dir(ai_dir: &Path) -> PathBuf {
    ai_dir.join("runtime").join(catalog::LLAMA_BUILD)
}

pub fn installed(ai_dir: &Path) -> Option<(InstalledRuntime, PathBuf)> {
    let dir = runtime_dir(ai_dir);
    let marker: InstalledRuntime =
        serde_json::from_slice(&std::fs::read(dir.join(MARKER)).ok()?).ok()?;
    let server = dir.join(&marker.server);
    server.is_file().then_some((marker, server))
}

/// Downloads, verifies and unpacks the engine. Older engine versions are removed.
pub async fn install(
    client: &reqwest::Client,
    ai_dir: &Path,
    package: &RuntimePackage,
    cancel: &CancellationToken,
    on_progress: impl FnMut(u64, u64),
) -> Result<InstalledRuntime, String> {
    let archive = ai_dir.join("downloads").join(package.file_name);
    let expected = Expected {
        url: package.url,
        size: package.size,
        sha256: package.sha256,
    };
    download_verified(client, &expected, &archive, cancel, on_progress)
        .await
        .map_err(|e: DownloadError| e.to_string())?;

    let dir = runtime_dir(ai_dir);
    let staging = dir.with_extension("staging");
    let kind = package.kind;
    let (archive2, staging2) = (archive.clone(), staging.clone());
    let server = tauri::async_runtime::spawn_blocking(move || unpack(&archive2, &staging2, kind))
        .await
        .map_err(|e| e.to_string())??;

    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    std::fs::rename(&staging, &dir).map_err(|e| e.to_string())?;
    std::fs::remove_file(&archive).ok();

    let marker = InstalledRuntime {
        build: catalog::LLAMA_BUILD.into(),
        backend: package.backend.into(),
        server,
    };
    std::fs::write(
        dir.join(MARKER),
        serde_json::to_vec_pretty(&marker).unwrap(),
    )
    .map_err(|e| e.to_string())?;
    remove_old_versions(ai_dir);
    Ok(marker)
}

/// Unpacks the archive into `into` and returns llama-server's path relative to it.
/// Both extractors refuse entries that would escape the target folder.
fn unpack(archive: &Path, into: &Path, kind: ArchiveKind) -> Result<PathBuf, String> {
    if into.exists() {
        std::fs::remove_dir_all(into).map_err(|e| e.to_string())?;
    }
    std::fs::create_dir_all(into).map_err(|e| e.to_string())?;
    let file = std::fs::File::open(archive).map_err(|e| e.to_string())?;
    match kind {
        ArchiveKind::Zip => zip::ZipArchive::new(file)
            .and_then(|mut z| z.extract(into))
            .map_err(|e| format!("Couldn't unpack the AI engine: {e}"))?,
        ArchiveKind::TarGz => tar::Archive::new(flate2::read::GzDecoder::new(file))
            .unpack(into)
            .map_err(|e| format!("Couldn't unpack the AI engine: {e}"))?,
    }

    let exe = if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    };
    let server =
        find_file(into, exe).ok_or("The AI engine download didn't contain llama-server.")?;
    make_executable(&server)?;
    Ok(server.strip_prefix(into).unwrap().to_path_buf())
}

fn find_file(dir: &Path, name: &str) -> Option<PathBuf> {
    for entry in std::fs::read_dir(dir).ok()?.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(found) = find_file(&path, name) {
                return Some(found);
            }
        } else if path.file_name().is_some_and(|n| n == name) {
            return Some(path);
        }
    }
    None
}

#[cfg(unix)]
fn make_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let mut perms = std::fs::metadata(path)
        .map_err(|e| e.to_string())?
        .permissions();
    perms.set_mode(perms.mode() | 0o755);
    std::fs::set_permissions(path, perms).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn make_executable(_: &Path) -> Result<(), String> {
    Ok(())
}

fn remove_old_versions(ai_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(ai_dir.join("runtime")) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name() != catalog::LLAMA_BUILD {
            std::fs::remove_dir_all(entry.path()).ok();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn unpacks_zip_and_finds_server() {
        let dir = tempfile::tempdir().unwrap();
        let archive = dir.path().join("a.zip");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&archive).unwrap());
        let opts = zip::write::SimpleFileOptions::default();
        let exe = if cfg!(windows) {
            "llama-server.exe"
        } else {
            "llama-server"
        };
        zip.start_file(format!("build/bin/{exe}"), opts).unwrap();
        zip.write_all(b"binary").unwrap();
        zip.start_file("build/bin/ggml.dll", opts).unwrap();
        zip.write_all(b"lib").unwrap();
        zip.finish().unwrap();

        let out = dir.path().join("out");
        let server = unpack(&archive, &out, ArchiveKind::Zip).unwrap();
        assert_eq!(server, Path::new("build").join("bin").join(exe));
        assert!(out.join("build/bin/ggml.dll").exists());
    }

    #[test]
    fn rejects_archive_without_server() {
        let dir = tempfile::tempdir().unwrap();
        let archive = dir.path().join("a.tar.gz");
        let gz = flate2::write::GzEncoder::new(
            std::fs::File::create(&archive).unwrap(),
            Default::default(),
        );
        let mut tar = tar::Builder::new(gz);
        let mut header = tar::Header::new_gnu();
        header.set_size(3);
        header.set_cksum();
        tar.append_data(&mut header, "readme.txt", &b"hey"[..])
            .unwrap();
        tar.into_inner().unwrap().finish().unwrap();

        let err = unpack(&archive, &dir.path().join("out"), ArchiveKind::TarGz).unwrap_err();
        assert!(err.contains("llama-server"));
    }
}
