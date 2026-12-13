//! On-device AI: downloads the llama.cpp engine and a model on request, runs
//! them locally, and streams answers to the UI. Nothing here sends documents
//! anywhere; the only network traffic is the explicit downloads.

pub mod catalog;
mod chat;
mod download;
mod hardware;
pub mod ocr;
mod runtime;
mod server;

use catalog::ModelInfo;
use chat::{ChatEvent, ChatMessage, ChatOptions};
use serde::{Deserialize, Serialize};
use server::{Device, LaunchOptions, Server};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio_util::sync::CancellationToken;

/// The model is unloaded after this long without use, to give memory back.
const IDLE_SHUTDOWN: Duration = Duration::from_secs(10 * 60);
/// Kept free on disk beyond the download itself.
const DISK_MARGIN: u64 = 500 * 1024 * 1024;

pub struct AiState {
    pub(crate) dir: PathBuf,
    pub(crate) client: reqwest::Client,
    server: tokio::sync::Mutex<Option<Server>>,
    download: Mutex<Option<CancellationToken>>,
    chats: Mutex<HashMap<String, CancellationToken>>,
    active_chats: AtomicUsize,
    devices: Mutex<Option<Vec<Device>>>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    active_model: Option<String>,
}

impl AiState {
    pub fn new(dir: PathBuf) -> Self {
        let client = reqwest::Client::builder()
            .user_agent(concat!("MintPDF/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(20))
            .build()
            .expect("HTTP client");
        Self {
            dir,
            client,
            server: tokio::sync::Mutex::new(None),
            download: Mutex::new(None),
            chats: Mutex::new(HashMap::new()),
            active_chats: AtomicUsize::new(0),
            devices: Mutex::new(None),
        }
    }

    fn settings(&self) -> Settings {
        std::fs::read(self.dir.join("settings.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    fn save_settings(&self, settings: &Settings) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        std::fs::write(
            self.dir.join("settings.json"),
            serde_json::to_vec_pretty(settings).unwrap(),
        )
        .map_err(|e| e.to_string())
    }

    fn model_file(&self, model: &ModelInfo) -> PathBuf {
        server::model_path(&self.dir, model.file_name)
    }

    fn is_installed(&self, model: &ModelInfo) -> bool {
        std::fs::metadata(self.model_file(model)).is_ok_and(|m| m.len() == model.size)
    }

    /// Stops the engine (used on exit and before deleting files).
    pub async fn shutdown(&self) {
        if let Some(mut server) = self.server.lock().await.take() {
            server.stop().await;
        }
    }

    /// Makes sure the engine is running the active model; starts or switches it if needed.
    async fn ensure_running(&self) -> Result<(), String> {
        let model_id = self
            .settings()
            .active_model
            .ok_or("Choose and download a model first.")?;
        let model = catalog::model(&model_id).ok_or("Unknown model.")?;
        if !self.is_installed(model) {
            return Err(format!("{} isn't downloaded yet.", model.name));
        }
        let (_, server_path) =
            runtime::installed(&self.dir).ok_or("The AI engine isn't installed yet.")?;

        let mut guard = self.server.lock().await;
        if let Some(server) = guard.as_mut() {
            if server.model_id == model.id && server.is_running() {
                return Ok(());
            }
            server.stop().await;
            *guard = None;
        }
        let server = Server::start(LaunchOptions {
            server: &server_path,
            model: &self.model_file(model),
            model_id: model.id,
            context: model.context,
        })
        .await?;
        *guard = Some(server);
        Ok(())
    }
}

/// Stops the engine after a period without use. Runs for the app's lifetime.
pub fn spawn_idle_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(30)).await;
            let state = app.state::<AiState>();
            let mut guard = state.server.lock().await;
            let Some(server) = guard.as_mut() else {
                continue;
            };
            let busy = state.active_chats.load(Ordering::SeqCst) > 0;
            if !server.is_running() || (!busy && server.idle_for() > IDLE_SHUTDOWN) {
                server.stop().await;
                *guard = None;
            }
        }
    });
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    entries
        .flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    #[serde(flatten)]
    info: &'static ModelInfo,
    installed: bool,
    /// Bytes of an unfinished download that can be resumed.
    partial_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    /// False if there is no llama.cpp build for this platform.
    available: bool,
    installed: bool,
    version: &'static str,
    backend: Option<String>,
    download_size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    running: bool,
    model_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    hardware: hardware::Hardware,
    devices: Vec<Device>,
    runtime: RuntimeStatus,
    models: Vec<ModelStatus>,
    recommended_model: Option<&'static str>,
    active_model: Option<String>,
    engine: EngineStatus,
    storage_dir: String,
    storage_used: u64,
    downloading: bool,
}

async fn engine_status(state: &AiState) -> EngineStatus {
    let mut guard = state.server.lock().await;
    if let Some(s) = guard.as_mut() {
        if s.is_running() {
            return EngineStatus {
                running: true,
                model_id: Some(s.model_id.clone()),
            };
        }
    }
    EngineStatus {
        running: false,
        model_id: None,
    }
}

#[tauri::command]
pub async fn ai_status(state: State<'_, AiState>) -> Result<AiStatus, String> {
    let installed_runtime = runtime::installed(&state.dir);
    let package = catalog::runtime_package();

    let cached = state.devices.lock().unwrap().clone();
    let devices = match (cached, &installed_runtime) {
        (Some(d), _) => d,
        (None, Some((_, server))) => {
            let d = server::list_devices(server).await;
            *state.devices.lock().unwrap() = Some(d.clone());
            d
        }
        (None, None) => Vec::new(),
    };

    let hardware = hardware::detect(&state.dir);
    let models = catalog::MODELS
        .iter()
        .map(|m| ModelStatus {
            info: m,
            installed: state.is_installed(m),
            partial_bytes: download::partial_size(&state.model_file(m)),
        })
        .collect();

    Ok(AiStatus {
        recommended_model: catalog::recommended_model(hardware.total_ram).map(|m| m.id),
        hardware,
        devices,
        runtime: RuntimeStatus {
            available: package.is_some(),
            installed: installed_runtime.is_some(),
            version: catalog::LLAMA_VERSION,
            backend: installed_runtime
                .map(|(r, _)| r.backend)
                .or_else(|| package.as_ref().map(|p| p.backend.to_string())),
            download_size: package.map(|p| p.size).unwrap_or(0),
        },
        models,
        active_model: state.settings().active_model,
        engine: engine_status(&state).await,
        storage_dir: state.dir.to_string_lossy().into_owned(),
        storage_used: dir_size(&state.dir),
        downloading: state.download.lock().unwrap().is_some(),
    })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    /// "engine" or "model"
    phase: &'static str,
    downloaded: u64,
    total: u64,
}

/// Downloads the engine (if needed) and then the model. Resumes partial downloads.
#[tauri::command]
pub async fn ai_download_model(
    state: State<'_, AiState>,
    model_id: String,
    on_progress: Channel<DownloadProgress>,
) -> Result<(), String> {
    let model = catalog::model(&model_id).ok_or("Unknown model.")?;
    let package = catalog::runtime_package()
        .ok_or("On-device AI isn't available for this kind of computer yet.")?;

    let cancel = {
        let mut slot = state.download.lock().unwrap();
        if slot.is_some() {
            return Err("Another download is already running.".into());
        }
        let token = CancellationToken::new();
        *slot = Some(token.clone());
        token
    };
    let result = async {
        let need_runtime = runtime::installed(&state.dir).is_none();
        let model_file = state.model_file(model);
        let mut needed = model
            .size
            .saturating_sub(download::partial_size(&model_file));
        if need_runtime {
            // The archive plus its unpacked contents.
            needed += package.size * 4;
        }
        let free = hardware::free_space(&state.dir);
        if !state.is_installed(model) && free < needed + DISK_MARGIN {
            return Err(format!(
                "Not enough disk space: {} MB needed, {} MB free.",
                (needed + DISK_MARGIN) / 1_000_000,
                free / 1_000_000
            ));
        }

        if need_runtime {
            let channel = on_progress.clone();
            runtime::install(
                &state.client,
                &state.dir,
                &package,
                &cancel,
                |downloaded, total| {
                    channel
                        .send(DownloadProgress {
                            phase: "engine",
                            downloaded,
                            total,
                        })
                        .ok();
                },
            )
            .await?;
            *state.devices.lock().unwrap() = None; // re-detect with the new engine
        }

        if !state.is_installed(model) {
            let expected = download::Expected {
                url: model.url,
                size: model.size,
                sha256: model.sha256,
            };
            download::download_verified(
                &state.client,
                &expected,
                &model_file,
                &cancel,
                |downloaded, total| {
                    on_progress
                        .send(DownloadProgress {
                            phase: "model",
                            downloaded,
                            total,
                        })
                        .ok();
                },
            )
            .await
            .map_err(|e| e.to_string())?;
        }

        let mut settings = state.settings();
        if settings.active_model.is_none() {
            settings.active_model = Some(model.id.to_string());
            state.save_settings(&settings)?;
        }
        Ok(())
    }
    .await;

    *state.download.lock().unwrap() = None;
    result
}

#[tauri::command]
pub fn ai_cancel_download(state: State<'_, AiState>) {
    if let Some(token) = state.download.lock().unwrap().as_ref() {
        token.cancel();
    }
}

#[tauri::command]
pub async fn ai_delete_model(state: State<'_, AiState>, model_id: String) -> Result<(), String> {
    let model = catalog::model(&model_id).ok_or("Unknown model.")?;
    {
        let mut guard = state.server.lock().await;
        if guard.as_ref().is_some_and(|s| s.model_id == model.id) {
            if let Some(mut s) = guard.take() {
                s.stop().await;
            }
        }
    }
    let file = state.model_file(model);
    for path in [file.clone(), download::part_path(&file)] {
        if path.exists() {
            std::fs::remove_file(&path)
                .map_err(|e| format!("Couldn't delete {}: {e}", path.display()))?;
        }
    }

    let mut settings = state.settings();
    if settings.active_model.as_deref() == Some(model.id) {
        settings.active_model = catalog::MODELS
            .iter()
            .find(|m| state.is_installed(m))
            .map(|m| m.id.to_string());
        state.save_settings(&settings)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_set_active_model(
    state: State<'_, AiState>,
    model_id: String,
) -> Result<(), String> {
    let model = catalog::model(&model_id).ok_or("Unknown model.")?;
    if !state.is_installed(model) {
        return Err(format!("{} isn't downloaded yet.", model.name));
    }
    state.save_settings(&Settings {
        active_model: Some(model.id.to_string()),
    })?;
    // A running engine with another model is replaced on next use.
    let mut guard = state.server.lock().await;
    if guard.as_ref().is_some_and(|s| s.model_id != model.id) {
        if let Some(mut s) = guard.take() {
            s.stop().await;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_start(state: State<'_, AiState>) -> Result<EngineStatus, String> {
    state.ensure_running().await?;
    Ok(engine_status(&state).await)
}

#[tauri::command]
pub async fn ai_stop(state: State<'_, AiState>) -> Result<(), String> {
    state.shutdown().await;
    Ok(())
}

/// Streams an answer to `messages`. Starts the engine if needed.
#[tauri::command]
pub async fn ai_chat(
    state: State<'_, AiState>,
    request_id: String,
    messages: Vec<ChatMessage>,
    options: Option<ChatOptions>,
    on_event: Channel<ChatEvent>,
) -> Result<(), String> {
    let cancel = CancellationToken::new();
    state
        .chats
        .lock()
        .unwrap()
        .insert(request_id.clone(), cancel.clone());
    state.active_chats.fetch_add(1, Ordering::SeqCst);

    let result = async {
        state.ensure_running().await?;
        let (base_url, api_key) = {
            let guard = state.server.lock().await;
            let server = guard.as_ref().ok_or("The AI engine stopped.")?;
            server.touch();
            (server.base_url(), server.api_key.clone())
        };
        chat::stream_chat(
            &base_url,
            &api_key,
            &messages,
            &options.unwrap_or_default(),
            &cancel,
            |event| {
                on_event.send(event).ok();
            },
        )
        .await;
        Ok::<(), String>(())
    }
    .await;

    state.chats.lock().unwrap().remove(&request_id);
    state.active_chats.fetch_sub(1, Ordering::SeqCst);
    if let Some(server) = state.server.lock().await.as_ref() {
        server.touch();
    }
    if let Err(message) = &result {
        on_event
            .send(ChatEvent::Error {
                message: message.clone(),
            })
            .ok();
    }
    result
}

#[tauri::command]
pub fn ai_cancel_chat(state: State<'_, AiState>, request_id: String) {
    if let Some(token) = state.chats.lock().unwrap().get(&request_id) {
        token.cancel();
    }
}

/// The engine's recent output, for troubleshooting and bug reports.
#[tauri::command]
pub async fn ai_engine_log(state: State<'_, AiState>) -> Result<String, String> {
    let guard = state.server.lock().await;
    Ok(guard
        .as_ref()
        .map(|s| s.recent_log(300))
        .unwrap_or_default())
}

/// Stops the engine and deletes everything AI-related: engine, models, settings.
#[tauri::command]
pub async fn ai_remove_all(state: State<'_, AiState>) -> Result<(), String> {
    ai_cancel_download(state.clone());
    state.shutdown().await;
    // Give a cancelled download a moment to release its file.
    tokio::time::sleep(Duration::from_millis(300)).await;
    if state.dir.exists() {
        std::fs::remove_dir_all(&state.dir)
            .map_err(|e| format!("Couldn't delete the AI files: {e}"))?;
    }
    *state.devices.lock().unwrap() = None;
    Ok(())
}
